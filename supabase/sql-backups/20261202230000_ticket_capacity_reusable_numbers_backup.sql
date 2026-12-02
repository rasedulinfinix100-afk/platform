-- BACKUP ONLY — captured from live Supabase project vdmvgafybznsdyfartfo on 2026-12-02.
-- Do not execute this file during normal deployment.
-- Restore the two original unique constraints only if no repeated draw-number rows
-- have been inserted since the capacity feature was enabled.
-- This file preserves the pre-change SQL functions and the two constraints
-- intentionally removed by the proposed ticket-capacity migration.

CREATE OR REPLACE FUNCTION public.ticket_purchase_create_v2(p_user_id uuid, p_draw_id uuid, p_ticket_price_bdt_atomic bigint, p_currency text, p_numbers integer[], p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_draw public.ticket_draws%rowtype;
  v_prize public.ticket_draw_prizes%rowtype;
  v_rate public.currency_rate_history%rowtype;
  v_rate_id uuid;
  v_purchase public.ticket_purchases%rowtype;
  v_wallet public.wallet_accounts%rowtype;
  v_charge bigint;
  v_numbers_count integer;
  v_existing public.ticket_purchases%rowtype;
  v_reference text;
begin
  if p_user_id is null or p_draw_id is null then raise exception 'invalid_purchase_request'; end if;
  if p_currency not in ('BDT','USDT') then raise exception 'invalid_currency'; end if;
  if p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid_idempotency_key'; end if;
  if p_numbers is null then raise exception 'invalid_ticket_numbers'; end if;
  select * into v_existing from public.ticket_purchases where user_id=p_user_id and idempotency_key=p_idempotency_key;
  if found then return jsonb_build_object('purchase_id',v_existing.id,'reference_no',v_existing.reference_no,'currency',v_existing.charged_currency,'charged_amount_atomic',v_existing.charged_amount_atomic,'status','completed','idempotent_replay',true); end if;

  select * into v_draw from public.ticket_draws where id=p_draw_id and status='open' and draw_at>now() for share;
  if not found then raise exception 'ticket_draw_unavailable'; end if;
  select * into v_prize from public.ticket_draw_prizes where draw_id=p_draw_id and ticket_price_bdt_atomic=p_ticket_price_bdt_atomic;
  if not found then raise exception 'ticket_price_unavailable_for_draw'; end if;
  if not exists(select 1 from public.ticket_price_tiers t where t.price_bdt_atomic=p_ticket_price_bdt_atomic and t.enabled=true) then
    raise exception 'ticket_price_disabled';
  end if;

  v_numbers_count:=cardinality(p_numbers);
  if v_numbers_count<>v_draw.numbers_per_purchase
    or (select count(distinct num) from unnest(p_numbers) as nums(num))<>v_numbers_count
    or exists(select 1 from unnest(p_numbers) as nums(num) where num<v_draw.number_min or num>v_draw.number_max) then
    raise exception 'invalid_ticket_numbers';
  end if;
  if p_currency='BDT' then
    v_charge:=v_prize.ticket_price_bdt_atomic;
  else
    select h.* into v_rate from public.currency_rate_settings s join public.currency_rate_history h on h.id=s.active_rate_id
      where s.singleton=true for share of s,h;
    if not found then raise exception 'usdt_rate_not_configured'; end if;
    v_rate_id:=v_rate.id;
    v_charge:=round((v_prize.ticket_price_bdt_atomic::numeric/100)/v_rate.rate_bdt_per_usdt*1000000)::bigint;
    if v_charge<=0 then raise exception 'invalid_converted_amount'; end if;
  end if;

  insert into public.wallet_accounts(user_id,currency) values(p_user_id,p_currency) on conflict(user_id,currency) do nothing;
  select * into v_wallet from public.wallet_accounts where user_id=p_user_id and currency=p_currency for update;
  if v_wallet.available_atomic<v_charge then raise exception 'insufficient_available_balance'; end if;
  v_reference:='TKT'||to_char(clock_timestamp() at time zone 'UTC','YYMMDD')||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));

  insert into public.ticket_purchases(reference_no,user_id,draw_id,ticket_price_bdt_atomic,prize_pool_bdt_atomic,charged_currency,charged_amount_atomic,rate_history_id,rate_bdt_per_usdt_snapshot,idempotency_key)
  values(v_reference,p_user_id,p_draw_id,v_prize.ticket_price_bdt_atomic,v_prize.prize_pool_bdt_atomic,p_currency,v_charge,v_rate_id,
    case when p_currency='USDT' then v_rate.rate_bdt_per_usdt else null end,btrim(p_idempotency_key))
  returning * into v_purchase;
  insert into public.ticket_purchase_numbers(draw_id,purchase_id,number)
    select p_draw_id,v_purchase.id,num::smallint from unnest(p_numbers) as nums(num) order by num;
  update public.wallet_accounts set available_atomic=available_atomic-v_charge,updated_at=now()
    where user_id=p_user_id and currency=p_currency returning * into v_wallet;
  insert into public.ticket_purchase_ledger(purchase_id,user_id,currency,amount_atomic,wallet_after_atomic)
    values(v_purchase.id,p_user_id,p_currency,-v_charge,v_wallet.available_atomic);
  return jsonb_build_object('purchase_id',v_purchase.id,'reference_no',v_purchase.reference_no,'currency',v_purchase.charged_currency,
    'charged_amount_atomic',v_purchase.charged_amount_atomic,'ticket_price_bdt_atomic',v_purchase.ticket_price_bdt_atomic,
    'prize_pool_bdt_atomic',v_purchase.prize_pool_bdt_atomic,'rate_bdt_per_usdt',v_purchase.rate_bdt_per_usdt_snapshot,
    'status','completed','idempotent_replay',false);
exception when unique_violation then
  if exists(select 1 from public.ticket_purchases where user_id=p_user_id and idempotency_key=p_idempotency_key) then
    select * into v_existing from public.ticket_purchases where user_id=p_user_id and idempotency_key=p_idempotency_key;
    return jsonb_build_object('purchase_id',v_existing.id,'reference_no',v_existing.reference_no,'currency',v_existing.charged_currency,
      'charged_amount_atomic',v_existing.charged_amount_atomic,'status','completed','idempotent_replay',true);
  end if;
  raise exception 'ticket_number_unavailable';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.ticket_issue_after_purchase_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_purchase public.ticket_purchases%rowtype;
  v_profile_id uuid;
  v_expected integer;
  v_count integer;
  v_numbers smallint[];
begin
  select * into v_purchase from public.ticket_purchases where id=new.purchase_id;
  if not found then raise exception 'ticket_purchase_not_found'; end if;
  select numbers_per_purchase into v_expected from public.ticket_draws where id=new.draw_id;
  select id into v_profile_id from public.profiles where auth_user_id=v_purchase.user_id;
  if v_profile_id is null then raise exception 'ticket_profile_not_found'; end if;
  select count(*)::integer,array_agg(number::smallint order by number)
    into v_count,v_numbers
  from public.ticket_purchase_numbers where purchase_id=new.purchase_id and draw_id=new.draw_id;
  if v_count=v_expected then
    if v_expected<>11 then raise exception 'ticket_number_count_not_supported_for_ticket_id'; end if;
    insert into public.ticket_issues(draw_id,profile_id,purchase_id,ticket_numbers,ticket_price_bdt_atomic,ticket_source)
    values(new.draw_id,v_profile_id,v_purchase.id,v_numbers,v_purchase.ticket_price_bdt_atomic,'purchase')
    on conflict(purchase_id) do nothing;
  elsif v_count>v_expected then
    raise exception 'ticket_number_count_exceeded';
  end if;
  return new;
end;
$function$
;

ALTER TABLE public.ticket_purchase_numbers
  ADD CONSTRAINT ticket_purchase_draw_number_unique UNIQUE (draw_id, number);

ALTER TABLE public.ticket_registry
  ADD CONSTRAINT ticket_registry_draw_number_unique UNIQUE (draw_id, ticket_number);

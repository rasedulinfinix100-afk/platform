-- Draw Management v2: per-draw ticket tiers, rank prizes, safe lifecycle, and purchase snapshot.
-- Additive migration. Existing Financial Functions and legacy draw/winner functions remain unchanged.
begin;

alter table public.ticket_draws
  drop constraint if exists ticket_draws_status_check;
alter table public.ticket_draws
  add constraint ticket_draws_status_check
  check (status in ('scheduled','open','hold','closed','drawn','cancelled'));
alter table public.ticket_draws
  add column if not exists hold_previous_status text
  check (hold_previous_status is null or hold_previous_status in ('scheduled','open'));

create table public.ticket_draw_prizes (
  draw_id uuid not null references public.ticket_draws(id) on delete cascade,
  ticket_price_bdt_atomic bigint not null references public.ticket_price_tiers(price_bdt_atomic) on delete restrict,
  prize_pool_bdt_atomic bigint not null check (prize_pool_bdt_atomic > 0),
  first_prize_bdt_atomic bigint not null check (first_prize_bdt_atomic > 0),
  second_prize_bdt_atomic bigint not null check (second_prize_bdt_atomic > 0),
  third_prize_bdt_atomic bigint not null check (third_prize_bdt_atomic > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (draw_id, ticket_price_bdt_atomic),
  constraint ticket_draw_prizes_total_check check (
    first_prize_bdt_atomic::numeric + second_prize_bdt_atomic::numeric + third_prize_bdt_atomic::numeric
      <= prize_pool_bdt_atomic::numeric
  )
);
create index ticket_draw_prizes_price_idx on public.ticket_draw_prizes(ticket_price_bdt_atomic);
alter table public.ticket_draw_prizes enable row level security;
revoke all on public.ticket_draw_prizes from public, anon, authenticated;
grant select, insert, update, delete on public.ticket_draw_prizes to service_role;

create or replace function public.currency_admin_create_draw_v2(
  p_actor_user_id uuid,
  p_draw_name text,
  p_draw_at timestamptz,
  p_prizes jsonb
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_draw public.ticket_draws%rowtype;
  v_item jsonb;
  v_count integer := 0;
  v_price bigint;
  v_pool bigint;
  v_first bigint;
  v_second bigint;
  v_third bigint;
begin
  if p_actor_user_id is null or not exists (
    select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  if p_draw_name is null or length(btrim(p_draw_name)) not between 3 and 100 then raise exception 'invalid_draw_name'; end if;
  if p_draw_at is null or p_draw_at <= now() then raise exception 'invalid_draw_time'; end if;
  if jsonb_typeof(p_prizes) <> 'array' or jsonb_array_length(p_prizes) < 1 or jsonb_array_length(p_prizes) > 7 then
    raise exception 'draw_prize_configuration_required';
  end if;

  insert into public.ticket_draws(draw_name,draw_at,status,number_min,number_max,numbers_per_purchase,created_by)
  values(btrim(p_draw_name),p_draw_at,'scheduled',1,72,11,p_actor_user_id)
  returning * into v_draw;

  for v_item in select value from jsonb_array_elements(p_prizes)
  loop
    v_price := (v_item->>'ticket_price_bdt_atomic')::bigint;
    v_pool := (v_item->>'prize_pool_bdt_atomic')::bigint;
    v_first := (v_item->>'first_prize_bdt_atomic')::bigint;
    v_second := (v_item->>'second_prize_bdt_atomic')::bigint;
    v_third := (v_item->>'third_prize_bdt_atomic')::bigint;
    if not exists(select 1 from public.ticket_price_tiers t where t.price_bdt_atomic=v_price and t.enabled=true) then
      raise exception 'ticket_price_unavailable';
    end if;
    if v_pool<=0 or v_first<=0 or v_second<=0 or v_third<=0
       or v_first::numeric+v_second::numeric+v_third::numeric>v_pool::numeric then
      raise exception 'invalid_prize_distribution';
    end if;
    insert into public.ticket_draw_prizes(
      draw_id,ticket_price_bdt_atomic,prize_pool_bdt_atomic,
      first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic
    ) values(v_draw.id,v_price,v_pool,v_first,v_second,v_third);
    v_count := v_count+1;
  end loop;

  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'ticket.draw.created.v2','ticket_draw',v_draw.id::text,
    jsonb_build_object('draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at,'prize_tiers',v_count));
  return jsonb_build_object('id',v_draw.id,'draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at,
    'status',v_draw.status,'prize_tiers',v_count);
end;
$$;

create or replace function public.currency_admin_update_draw_v2(
  p_actor_user_id uuid,
  p_draw_id uuid,
  p_draw_name text,
  p_draw_at timestamptz,
  p_prizes jsonb
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_draw public.ticket_draws%rowtype;
  v_item jsonb;
  v_count integer := 0;
  v_price bigint;
  v_pool bigint;
  v_first bigint;
  v_second bigint;
  v_third bigint;
begin
  if p_actor_user_id is null or not exists (
    select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  if p_draw_id is null then raise exception 'invalid_draw_id'; end if;
  if p_draw_name is null or length(btrim(p_draw_name)) not between 3 and 100 then raise exception 'invalid_draw_name'; end if;
  if p_draw_at is null or p_draw_at<=now() then raise exception 'invalid_draw_time'; end if;
  if jsonb_typeof(p_prizes)<>'array' or jsonb_array_length(p_prizes)<1 or jsonb_array_length(p_prizes)>7 then
    raise exception 'draw_prize_configuration_required';
  end if;

  select * into v_draw from public.ticket_draws where id=p_draw_id for update;
  if not found then raise exception 'draw_not_found'; end if;
  if v_draw.status not in ('scheduled','hold') then raise exception 'draw_edit_locked_after_sales_open'; end if;
  if exists(select 1 from public.ticket_purchases p where p.draw_id=p_draw_id) then
    raise exception 'draw_edit_locked_after_purchase';
  end if;

  update public.ticket_draws set draw_name=btrim(p_draw_name),draw_at=p_draw_at,updated_at=now()
  where id=p_draw_id returning * into v_draw;
  delete from public.ticket_draw_prizes where draw_id=p_draw_id;

  for v_item in select value from jsonb_array_elements(p_prizes)
  loop
    v_price := (v_item->>'ticket_price_bdt_atomic')::bigint;
    v_pool := (v_item->>'prize_pool_bdt_atomic')::bigint;
    v_first := (v_item->>'first_prize_bdt_atomic')::bigint;
    v_second := (v_item->>'second_prize_bdt_atomic')::bigint;
    v_third := (v_item->>'third_prize_bdt_atomic')::bigint;
    if not exists(select 1 from public.ticket_price_tiers t where t.price_bdt_atomic=v_price and t.enabled=true) then raise exception 'ticket_price_unavailable'; end if;
    if v_pool<=0 or v_first<=0 or v_second<=0 or v_third<=0
       or v_first::numeric+v_second::numeric+v_third::numeric>v_pool::numeric then raise exception 'invalid_prize_distribution'; end if;
    insert into public.ticket_draw_prizes(draw_id,ticket_price_bdt_atomic,prize_pool_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic)
    values(p_draw_id,v_price,v_pool,v_first,v_second,v_third);
    v_count:=v_count+1;
  end loop;

  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'ticket.draw.updated.v2','ticket_draw',p_draw_id::text,
    jsonb_build_object('draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at,'prize_tiers',v_count));
  return jsonb_build_object('id',v_draw.id,'draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at,'status',v_draw.status,'prize_tiers',v_count);
end;
$$;

create or replace function public.currency_admin_duplicate_draw_next_day(
  p_actor_user_id uuid,p_source_draw_id uuid
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare v_source public.ticket_draws%rowtype; v_copy public.ticket_draws%rowtype; v_count integer;
begin
  if p_actor_user_id is null or not exists (
    select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  select * into v_source from public.ticket_draws where id=p_source_draw_id for share;
  if not found then raise exception 'draw_not_found'; end if;
  if v_source.status='drawn' or v_source.status='cancelled' then raise exception 'draw_cannot_be_duplicated'; end if;
  if v_source.draw_at + interval '1 day' <= now() then raise exception 'duplicate_draw_time_passed'; end if;
  select count(*) into v_count from public.ticket_draw_prizes where draw_id=p_source_draw_id;
  if v_count=0 then raise exception 'draw_prize_configuration_required'; end if;

  insert into public.ticket_draws(draw_name,draw_at,status,number_min,number_max,numbers_per_purchase,created_by)
  values(left(v_source.draw_name,92)||' - Copy',v_source.draw_at+interval '1 day','scheduled',
    v_source.number_min,v_source.number_max,v_source.numbers_per_purchase,p_actor_user_id)
  returning * into v_copy;
  insert into public.ticket_draw_prizes(draw_id,ticket_price_bdt_atomic,prize_pool_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic)
  select v_copy.id,ticket_price_bdt_atomic,prize_pool_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic
  from public.ticket_draw_prizes where draw_id=p_source_draw_id;
  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'ticket.draw.duplicated.next_day','ticket_draw',v_copy.id::text,
    jsonb_build_object('source_draw_id',p_source_draw_id,'draw_at',v_copy.draw_at));
  return jsonb_build_object('id',v_copy.id,'draw_name',v_copy.draw_name,'draw_at',v_copy.draw_at,'status',v_copy.status);
end;
$$;

create or replace function public.currency_admin_set_draw_status_v2(
  p_actor_user_id uuid,p_draw_id uuid,p_status text
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare v_before public.ticket_draws%rowtype; v_after public.ticket_draws%rowtype; v_next text;
begin
  if p_actor_user_id is null or not exists (
    select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  if p_status not in ('open','hold','closed','cancelled') then raise exception 'invalid_draw_status'; end if;
  select * into v_before from public.ticket_draws where id=p_draw_id for update;
  if not found then raise exception 'draw_not_found'; end if;
  if v_before.status='drawn' then raise exception 'draw_already_finalized'; end if;
  if p_status='open' then
    if v_before.draw_at<=now() then raise exception 'draw_time_passed'; end if;
    if v_before.status not in ('scheduled','hold') then raise exception 'invalid_draw_transition'; end if;
    v_next := 'open';
  elsif p_status='hold' then
    if v_before.status<>'open' then raise exception 'only_open_draw_can_be_held'; end if;
    update public.ticket_draws set hold_previous_status='open' where id=p_draw_id;
    v_next := 'hold';
  elsif p_status='closed' then
    if v_before.status not in ('open','hold') then raise exception 'invalid_draw_transition'; end if;
    v_next := 'closed';
  else
    if v_before.status not in ('scheduled','open','hold') then raise exception 'invalid_draw_transition'; end if;
    v_next := 'cancelled';
  end if;
  update public.ticket_draws set status=v_next,hold_previous_status=case when v_next='hold' then 'open' else null end,updated_at=now()
  where id=p_draw_id returning * into v_after;
  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'ticket.draw.status_updated.v2','ticket_draw',p_draw_id::text,
    jsonb_build_object('from',v_before.status,'to',v_after.status));
  return jsonb_build_object('id',v_after.id,'draw_name',v_after.draw_name,'draw_at',v_after.draw_at,'status',v_after.status);
end;
$$;

create or replace function public.ticket_purchase_create_v2(
  p_user_id uuid,p_draw_id uuid,p_ticket_price_bdt_atomic bigint,p_currency text,p_numbers integer[],p_idempotency_key text
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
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
$$;

revoke all on function public.currency_admin_create_draw_v2(uuid,text,timestamptz,jsonb) from public,anon,authenticated;
revoke all on function public.currency_admin_update_draw_v2(uuid,uuid,text,timestamptz,jsonb) from public,anon,authenticated;
revoke all on function public.currency_admin_duplicate_draw_next_day(uuid,uuid) from public,anon,authenticated;
revoke all on function public.currency_admin_set_draw_status_v2(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.ticket_purchase_create_v2(uuid,uuid,bigint,text,integer[],text) from public,anon,authenticated;
grant execute on function public.currency_admin_create_draw_v2(uuid,text,timestamptz,jsonb) to service_role;
grant execute on function public.currency_admin_update_draw_v2(uuid,uuid,text,timestamptz,jsonb) to service_role;
grant execute on function public.currency_admin_duplicate_draw_next_day(uuid,uuid) to service_role;
grant execute on function public.currency_admin_set_draw_status_v2(uuid,uuid,text) to service_role;
grant execute on function public.ticket_purchase_create_v2(uuid,uuid,bigint,text,integer[],text) to service_role;

commit;

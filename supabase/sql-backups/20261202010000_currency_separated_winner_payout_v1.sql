-- Currency-separated Draw winners and atomic wallet payouts.
-- Additive versioned migration. Existing financial/winner RPC bodies are untouched.

alter table public.ticket_winners
  add column if not exists prize_currency text,
  add column if not exists prize_amount_atomic bigint,
  add column if not exists rate_bdt_per_usdt_snapshot numeric(20,8);

alter table public.ticket_winners
  add constraint ticket_winners_prize_currency_check
  check (prize_currency is null or prize_currency in ('BDT','USDT'));

alter table public.ticket_winners
  add constraint ticket_winners_prize_amount_atomic_check
  check (prize_amount_atomic is null or prize_amount_atomic > 0);

-- A rank may now be awarded once per currency; NULL legacy/manual currency
-- is treated as BDT for uniqueness compatibility.
drop index if exists public.ticket_winners_draw_tier_rank_unique;
create unique index ticket_winners_draw_tier_rank_currency_unique
  on public.ticket_winners(draw_id,ticket_price_bdt_atomic,winner_rank,(coalesce(prize_currency,'BDT')))
  where draw_id is not null and winner_rank is not null;

-- Preserve all existing ledger types and add the new winner credit types.
alter table public.wallet_ledger drop constraint wallet_ledger_entry_type_check;
alter table public.wallet_ledger
  add constraint wallet_ledger_entry_type_check
  check (entry_type = any (array[
    'deposit_credit','withdrawal_reserve','withdrawal_release',
    'withdrawal_paid','admin_adjustment','winner_credit'
  ]::text[]));

alter table public.wallet_ledger drop constraint wallet_ledger_reference_type_check;
alter table public.wallet_ledger
  add constraint wallet_ledger_reference_type_check
  check (reference_type = any (array['deposit','withdrawal','admin','ticket_winner']::text[]));

create index if not exists ticket_winners_currency_draw_idx
  on public.ticket_winners(draw_id,prize_currency,ticket_price_bdt_atomic,winner_rank);

create or replace function public.winner_admin_currency_precheck_v1(
  p_actor_user_id uuid,
  p_draw_id uuid,
  p_currency text
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_draw public.ticket_draws%rowtype;
  v_tier record;
  v_rows jsonb := '[]'::jsonb;
  v_total integer := 0;
  v_required integer := 0;
  v_ready boolean := true;
  v_count integer;
  v_missing text[];
begin
  if p_actor_user_id is null or not exists (
    select 1 from auth.users u
    where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  if p_currency not in ('BDT','USDT') then raise exception 'invalid_currency'; end if;
  select * into v_draw from public.ticket_draws where id=p_draw_id;
  if not found then raise exception 'draw_not_found'; end if;
  if v_draw.status not in ('closed','drawn') then raise exception 'draw_must_be_closed'; end if;

  for v_tier in
    select * from public.ticket_draw_prizes where draw_id=p_draw_id order by ticket_price_bdt_atomic
  loop
    select count(*)::integer into v_count
    from public.ticket_issues ti
    join public.ticket_purchases tp on tp.id=ti.purchase_id
    where ti.draw_id=p_draw_id
      and ti.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic
      and ti.ticket_source='purchase'
      and tp.charged_currency=p_currency
      and tp.user_id is not null
      and not exists(select 1 from public.ticket_winners w where w.ticket_issue_id=ti.id)
      and not exists(select 1 from public.ticket_winners w where w.profile_id=ti.profile_id);

    v_total:=v_total+v_count;
    v_required:=v_required+3;
    select array_agg(r) into v_missing
    from unnest(array['first','second','third']::text[]) r
    where not exists(
      select 1 from public.ticket_winners w
      where w.draw_id=p_draw_id
        and w.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic
        and w.winner_rank=r
        and coalesce(w.prize_currency,'BDT')=p_currency
    );
    if coalesce(cardinality(v_missing),0)>0 and v_count<cardinality(v_missing) then
      v_ready:=false;
    end if;
    v_rows:=v_rows||jsonb_build_array(jsonb_build_object(
      'ticket_price_bdt_atomic',v_tier.ticket_price_bdt_atomic,
      'eligible_profiles',v_count,
      'required',coalesce(cardinality(v_missing),0),
      'missing_ranks',coalesce(to_jsonb(v_missing),'[]'::jsonb)
    ));
  end loop;

  return jsonb_build_object(
    'draw_id',p_draw_id,'currency',p_currency,'ready',v_ready,
    'available_total',v_total,'tiers',v_rows
  );
end;
$function$;

create or replace function public.winner_admin_pick_random_currency_v1(
  p_actor_user_id uuid,
  p_draw_id uuid,
  p_currency text
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_draw public.ticket_draws%rowtype;
  v_tier public.ticket_draw_prizes%rowtype;
  v_ticket public.ticket_issues%rowtype;
  v_purchase public.ticket_purchases%rowtype;
  v_rank text;
  v_prize_bdt bigint;
  v_prize_atomic bigint;
  v_rate numeric(20,8);
  v_user_id uuid;
  v_wallet public.wallet_accounts%rowtype;
  v_winner_id uuid;
  v_ledger_id bigint;
  v_count integer:=0;
  v_results jsonb:='[]'::jsonb;
begin
  perform pg_catalog.pg_advisory_xact_lock(784211,1);
  if p_actor_user_id is null or not exists(
    select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  if p_currency not in ('BDT','USDT') then raise exception 'invalid_currency'; end if;

  select * into v_draw from public.ticket_draws where id=p_draw_id for update;
  if not found then raise exception 'draw_not_found'; end if;
  if v_draw.status not in ('closed','drawn') then raise exception 'draw_must_be_closed'; end if;

  for v_tier in
    select * from public.ticket_draw_prizes where draw_id=p_draw_id order by ticket_price_bdt_atomic
  loop
    foreach v_rank in array array['first','second','third']
    loop
      if exists(
        select 1 from public.ticket_winners w
        where w.draw_id=p_draw_id
          and w.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic
          and w.winner_rank=v_rank
          and coalesce(w.prize_currency,'BDT')=p_currency
      ) then continue; end if;

      select ti.* into v_ticket
      from public.ticket_issues ti
      join public.ticket_purchases tp on tp.id=ti.purchase_id
      where ti.draw_id=p_draw_id
        and ti.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic
        and ti.ticket_source='purchase'
        and tp.charged_currency=p_currency
        and not exists(select 1 from public.ticket_winners w where w.ticket_issue_id=ti.id)
        and not exists(select 1 from public.ticket_winners w where w.profile_id=ti.profile_id)
      order by pg_catalog.random()
      limit 1
      for update of ti skip locked;
      if not found then raise exception 'not_enough_eligible_tickets_for_currency_pool'; end if;

      select * into v_purchase from public.ticket_purchases where id=v_ticket.purchase_id;
      v_prize_bdt:=case v_rank
        when 'first' then v_tier.first_prize_bdt_atomic
        when 'second' then v_tier.second_prize_bdt_atomic
        else v_tier.third_prize_bdt_atomic end;

      if p_currency='BDT' then
        v_prize_atomic:=v_prize_bdt;
        v_rate:=null;
      else
        v_rate:=v_purchase.rate_bdt_per_usdt_snapshot;
        if v_rate is null or v_rate<=0 then raise exception 'purchase_rate_snapshot_missing'; end if;
        v_prize_atomic:=round(v_prize_bdt::numeric*10000/v_rate)::bigint;
        if v_prize_atomic<=0 then raise exception 'invalid_converted_prize'; end if;
      end if;

      insert into public.ticket_winners(
        draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,
        winner_at,result_at,created_by,ticket_issue_id,winner_rank,
        prize_amount_bdt_atomic,prize_currency,prize_amount_atomic,rate_bdt_per_usdt_snapshot
      ) values(
        p_draw_id,v_ticket.profile_id,'random',v_ticket.purchase_id,
        v_ticket.ticket_price_bdt_atomic,now(),v_draw.draw_at,p_actor_user_id,
        v_ticket.id,v_rank,v_prize_bdt,p_currency,v_prize_atomic,v_rate
      ) returning id into v_winner_id;

      v_user_id:=v_purchase.user_id;
      insert into public.wallet_accounts(user_id,currency)
        values(v_user_id,p_currency) on conflict(user_id,currency) do nothing;
      select * into v_wallet from public.wallet_accounts
        where user_id=v_user_id and currency=p_currency for update;
      update public.wallet_accounts
        set available_atomic=available_atomic+v_prize_atomic,updated_at=now()
        where user_id=v_user_id and currency=p_currency
        returning * into v_wallet;

      insert into public.wallet_ledger(
        user_id,currency,entry_type,amount_atomic,available_after,reserved_after,
        reference_type,reference_id,idempotency_key,actor_user_id,details
      ) values(
        v_user_id,p_currency,'winner_credit',v_prize_atomic,
        v_wallet.available_atomic,v_wallet.reserved_atomic,
        'ticket_winner',v_winner_id,'winner:'||v_winner_id::text,
        p_actor_user_id,
        pg_catalog.jsonb_build_object(
          'draw_id',p_draw_id,'ticket_issue_id',v_ticket.id,
          'purchase_id',v_purchase.id,'winner_rank',v_rank,
          'prize_amount_bdt_atomic',v_prize_bdt,
          'prize_amount_atomic',v_prize_atomic,
          'prize_currency',p_currency,
          'rate_bdt_per_usdt_snapshot',v_rate
        )
      ) returning id into v_ledger_id;

      v_count:=v_count+1;
      v_results:=v_results||jsonb_build_array(pg_catalog.jsonb_build_object(
        'winner_id',v_winner_id,'ticket_id',v_ticket.id,
        'ticket_code',v_ticket.ticket_code,'winner_rank',v_rank,
        'ticket_price_bdt_atomic',v_ticket.ticket_price_bdt_atomic,
        'prize_amount_bdt_atomic',v_prize_bdt,
        'prize_amount_atomic',v_prize_atomic,
        'prize_currency',p_currency,
        'rate_bdt_per_usdt_snapshot',v_rate,
        'profile_id',v_ticket.profile_id,'ledger_id',v_ledger_id
      ));
    end loop;
  end loop;

  if v_count=0 then raise exception 'no_pending_currency_winners'; end if;
  update public.ticket_draws set status='drawn',updated_at=now() where id=p_draw_id;
  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'winner.random.pick.currency.v1','ticket_draw',p_draw_id::text,
    pg_catalog.jsonb_build_object('currency',p_currency,'winner_count',v_count,'winners',v_results));

  return pg_catalog.jsonb_build_object(
    'draw_id',p_draw_id,'currency',p_currency,'winner_count',v_count,'winners',v_results
  );
end;
$function$;

revoke all on function public.winner_admin_currency_precheck_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.winner_admin_currency_precheck_v1(uuid,uuid,text) to service_role;
revoke all on function public.winner_admin_pick_random_currency_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.winner_admin_pick_random_currency_v1(uuid,uuid,text) to service_role;

comment on function public.winner_admin_pick_random_currency_v1(uuid,uuid,text) is
'Currency-specific random winner selection and atomic same-currency wallet credit. Uses the purchase-time exchange-rate snapshot for USDT prizes. Existing winner/financial functions remain untouched.';

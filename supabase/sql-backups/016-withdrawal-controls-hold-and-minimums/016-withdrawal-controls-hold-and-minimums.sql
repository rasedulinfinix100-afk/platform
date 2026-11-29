-- Migration 016: withdrawal-specific minimums and safe Admin hold workflow.
-- Existing deposit minimums remain unchanged; withdrawal minimums are initialized
-- from each method's current minimum to preserve existing customer behavior.
-- Hold never releases or spends reserved funds. A held request remembers its prior state.

begin;

alter table public.financial_payment_methods
  add column withdrawal_min_amount_atomic bigint;

update public.financial_payment_methods
   set withdrawal_min_amount_atomic = min_amount_atomic
 where withdrawal_min_amount_atomic is null;

alter table public.financial_payment_methods
  alter column withdrawal_min_amount_atomic set not null;

alter table public.financial_payment_methods
  add constraint financial_payment_methods_withdrawal_min_check
  check (
    withdrawal_min_amount_atomic > 0
    and withdrawal_min_amount_atomic <= max_amount_atomic
  );

alter table public.withdrawal_requests
  add column held_from_status text;

alter table public.withdrawal_requests
  drop constraint if exists withdrawal_requests_status_check;

alter table public.withdrawal_requests
  add constraint withdrawal_requests_status_check
  check (status = any (array[
    'pending','approved','on_hold','rejected','paid','failed','cancelled'
  ]::text[]));

alter table public.withdrawal_requests
  add constraint withdrawal_requests_held_from_status_check
  check (
    (status = 'on_hold' and held_from_status in ('pending','approved'))
    or
    (status <> 'on_hold' and held_from_status is null)
  );

create or replace function public.financial_create_withdrawal(
  p_user_id uuid,
  p_currency text,
  p_amount_atomic bigint,
  p_payment_method text,
  p_payment_channel text,
  p_network text,
  p_destination_account text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_method public.financial_payment_methods%rowtype;
  v_wallet public.wallet_accounts%rowtype;
  v_row public.withdrawal_requests%rowtype;
  v_fee bigint;
begin
  if p_user_id is null or p_amount_atomic is null or p_amount_atomic <= 0 then
    raise exception 'invalid_request';
  end if;

  select * into v_method
    from public.financial_payment_methods
   where id = p_payment_method
     and currency = p_currency
     and enabled = true
   for share;

  if not found then raise exception 'payment_method_unavailable'; end if;

  if p_amount_atomic < v_method.withdrawal_min_amount_atomic
     or p_amount_atomic > v_method.max_amount_atomic then
    raise exception 'withdrawal_amount_out_of_range';
  end if;

  if p_currency = 'BDT'
     and (p_payment_channel is distinct from v_method.channel or p_network is not null) then
    raise exception 'invalid_local_withdrawal_details';
  end if;

  if p_currency = 'USDT'
     and (p_network is distinct from 'BEP20'
       or p_network is distinct from v_method.network
       or p_payment_channel is not null) then
    raise exception 'invalid_crypto_withdrawal_details';
  end if;

  if length(btrim(coalesce(p_destination_account, ''))) not between 6 and 200 then
    raise exception 'invalid_destination';
  end if;

  insert into public.wallet_accounts(user_id, currency)
  values (p_user_id, p_currency)
  on conflict do nothing;

  select * into v_wallet
    from public.wallet_accounts
   where user_id = p_user_id and currency = p_currency
   for update;

  v_fee := v_method.fee_atomic;

  if v_wallet.available_atomic < p_amount_atomic + v_fee then
    raise exception 'insufficient_available_balance';
  end if;

  update public.wallet_accounts
     set available_atomic = available_atomic - p_amount_atomic - v_fee,
         reserved_atomic = reserved_atomic + p_amount_atomic,
         updated_at = now()
   where user_id = p_user_id and currency = p_currency
   returning * into v_wallet;

  insert into public.withdrawal_requests(
    reference_no,user_id,currency,amount_atomic,fee_atomic,
    payment_method,payment_channel,network,destination_account
  )
  values (
    public.financial_create_reference('WDR'),p_user_id,p_currency,p_amount_atomic,v_fee,
    p_payment_method,p_payment_channel,p_network,btrim(p_destination_account)
  )
  returning * into v_row;

  insert into public.wallet_ledger(
    user_id,currency,entry_type,amount_atomic,available_after,reserved_after,
    reference_type,reference_id,idempotency_key,actor_user_id
  )
  values (
    p_user_id,p_currency,'withdrawal_reserve',-(p_amount_atomic+v_fee),
    v_wallet.available_atomic,v_wallet.reserved_atomic,'withdrawal',v_row.id,
    'withdrawal-reserve:'||v_row.id,p_user_id
  );

  return jsonb_build_object(
    'id',v_row.id,'reference_no',v_row.reference_no,'status',v_row.status,
    'available_atomic',v_wallet.available_atomic,'reserved_atomic',v_wallet.reserved_atomic
  );
end;
$function$;

create or replace function public.financial_review_withdrawal(
  p_withdrawal_id uuid,
  p_actor_id uuid,
  p_decision text,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v public.withdrawal_requests%rowtype;
  w public.wallet_accounts%rowtype;
  v_release_reserved boolean := false;
  v_next_status text;
begin
  if p_decision not in ('approved','rejected','paid','failed','hold','release_hold') then
    raise exception 'invalid_decision';
  end if;

  select * into v
    from public.withdrawal_requests
   where id = p_withdrawal_id
   for update;

  if not found then raise exception 'withdrawal_not_found'; end if;

  if p_decision = 'hold' then
    if v.status not in ('pending','approved') then
      raise exception 'invalid_withdrawal_transition';
    end if;
    update public.withdrawal_requests
       set status = 'on_hold',
           held_from_status = v.status,
           review_reason = nullif(btrim(p_reason),''),
           reviewed_by = p_actor_id,
           reviewed_at = now(),
           updated_at = now()
     where id = v.id
     returning * into v;

  elsif p_decision = 'release_hold' then
    if v.status <> 'on_hold' or v.held_from_status not in ('pending','approved') then
      raise exception 'invalid_withdrawal_transition';
    end if;
    v_next_status := v.held_from_status;
    update public.withdrawal_requests
       set status = v_next_status,
           held_from_status = null,
           review_reason = nullif(btrim(p_reason),''),
           reviewed_by = p_actor_id,
           reviewed_at = now(),
           updated_at = now()
     where id = v.id
     returning * into v;

  else
    if p_decision = 'approved' and v.status <> 'pending' then
      raise exception 'invalid_withdrawal_transition';
    elsif p_decision = 'paid' and v.status <> 'approved' then
      raise exception 'invalid_withdrawal_transition';
    elsif p_decision = 'rejected' and v.status not in ('pending','approved','on_hold') then
      raise exception 'invalid_withdrawal_transition';
    elsif p_decision = 'failed'
      and not (v.status = 'approved' or (v.status = 'on_hold' and v.held_from_status = 'approved')) then
      raise exception 'invalid_withdrawal_transition';
    end if;

    v_release_reserved :=
      p_decision in ('rejected','failed')
      and (v.status = 'approved' or (v.status = 'on_hold' and v.held_from_status = 'approved'));

    if p_decision in ('paid','rejected','failed') and
       (p_decision = 'paid' or v_release_reserved) then
      select * into w
        from public.wallet_accounts
       where user_id = v.user_id and currency = v.currency
       for update;

      if not found or w.reserved_atomic < v.amount_atomic then
        raise exception 'withdrawal_reserved_balance_inconsistent';
      end if;

      if p_decision in ('rejected','failed') then
        update public.wallet_accounts
           set available_atomic = available_atomic + v.amount_atomic + v.fee_atomic,
               reserved_atomic = reserved_atomic - v.amount_atomic,
               updated_at = now()
         where user_id = v.user_id and currency = v.currency
         returning * into w;

        insert into public.wallet_ledger(
          user_id,currency,entry_type,amount_atomic,available_after,reserved_after,
          reference_type,reference_id,idempotency_key,actor_user_id
        )
        values (
          v.user_id,v.currency,'withdrawal_release',v.amount_atomic+v.fee_atomic,
          w.available_atomic,w.reserved_atomic,'withdrawal',v.id,
          'withdrawal-release:'||v.id,p_actor_id
        );

      elsif p_decision = 'paid' then
        update public.wallet_accounts
           set reserved_atomic = reserved_atomic - v.amount_atomic,
               updated_at = now()
         where user_id = v.user_id and currency = v.currency
         returning * into w;

        insert into public.wallet_ledger(
          user_id,currency,entry_type,amount_atomic,available_after,reserved_after,
          reference_type,reference_id,idempotency_key,actor_user_id
        )
        values (
          v.user_id,v.currency,'withdrawal_paid',-v.amount_atomic,
          w.available_atomic,w.reserved_atomic,'withdrawal',v.id,
          'withdrawal-paid:'||v.id,p_actor_id
        );
      end if;
    end if;

    update public.withdrawal_requests
       set status = p_decision,
           held_from_status = null,
           review_reason = nullif(btrim(p_reason),''),
           reviewed_by = p_actor_id,
           reviewed_at = now(),
           paid_at = case when p_decision = 'paid' then now() else paid_at end,
           updated_at = now()
     where id = v.id
     returning * into v;
  end if;

  insert into public.admin_audit_log(
    actor_user_id,target_user_id,action,entity_type,entity_id,details
  )
  values (
    p_actor_id,v.user_id,'withdrawal.'||p_decision,'withdrawal',v.id::text,
    jsonb_build_object(
      'reference_no',v.reference_no,'amount_atomic',v.amount_atomic,
      'fee_atomic',v.fee_atomic,'currency',v.currency,'reason',p_reason,
      'status',v.status,'held_from_status',v.held_from_status
    )
  );

  return jsonb_build_object(
    'id',v.id,'reference_no',v.reference_no,'status',v.status,
    'held_from_status',v.held_from_status
  );
end;
$function$;

revoke all on function public.financial_create_withdrawal(uuid,text,bigint,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.financial_create_withdrawal(uuid,text,bigint,text,text,text,text)
  to service_role;

revoke all on function public.financial_review_withdrawal(uuid,uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.financial_review_withdrawal(uuid,uuid,text,text)
  to service_role;

commit;

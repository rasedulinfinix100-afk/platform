-- Migration 020: release reserved funds when a Pending withdrawal is rejected.
-- Withdrawal requests reserve funds at creation; Hold does not alter that reservation.

begin;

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

    -- Withdrawal creation reserves funds immediately, including while Pending.
    -- Therefore rejection must release the reservation from Pending, Approved, or either Hold origin.
    v_release_reserved :=
      p_decision in ('rejected','failed')
      and (
        v.status in ('pending','approved')
        or (v.status = 'on_hold' and v.held_from_status in ('pending','approved'))
      );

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


revoke all on function public.financial_review_withdrawal(uuid,uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.financial_review_withdrawal(uuid,uuid,text,text)
  to service_role;

commit;

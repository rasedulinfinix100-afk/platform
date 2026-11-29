-- Financial hardening: reviewer/actor indexes and safe failed-withdrawal release.
-- Scope: only the financial workflow objects introduced by migration 011.
create index if not exists deposit_requests_reviewed_by_idx
  on public.deposit_requests (reviewed_by) where reviewed_by is not null;
create index if not exists withdrawal_requests_reviewed_by_idx
  on public.withdrawal_requests (reviewed_by) where reviewed_by is not null;
create index if not exists wallet_ledger_actor_user_id_idx
  on public.wallet_ledger (actor_user_id) where actor_user_id is not null;

create or replace function public.financial_review_withdrawal(
  p_withdrawal_id uuid,
  p_actor_id uuid,
  p_decision text,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v public.withdrawal_requests%rowtype;
  w public.wallet_accounts%rowtype;
begin
  if p_decision not in ('approved','rejected','paid','failed') then
    raise exception 'invalid_decision';
  end if;

  select * into v
    from public.withdrawal_requests
   where id=p_withdrawal_id
   for update;

  if not found then raise exception 'withdrawal_not_found'; end if;

  if (p_decision in ('approved','rejected') and v.status<>'pending')
     or (p_decision in ('paid','failed') and v.status<>'approved') then
    raise exception 'invalid_withdrawal_transition';
  end if;

  select * into w
    from public.wallet_accounts
   where user_id=v.user_id and currency=v.currency
   for update;

  if p_decision in ('rejected','failed') then
    update public.wallet_accounts
       set available_atomic=available_atomic+v.amount_atomic+v.fee_atomic,
           reserved_atomic=reserved_atomic-v.amount_atomic,
           updated_at=now()
     where user_id=v.user_id and currency=v.currency
     returning * into w;

    insert into public.wallet_ledger(
      user_id,currency,entry_type,amount_atomic,available_after,reserved_after,
      reference_type,reference_id,idempotency_key,actor_user_id
    ) values (
      v.user_id,v.currency,
      case when p_decision='failed' then 'withdrawal_failed_release' else 'withdrawal_release' end,
      v.amount_atomic+v.fee_atomic,w.available_atomic,w.reserved_atomic,
      'withdrawal',v.id,'withdrawal-'||p_decision||'-release:'||v.id,p_actor_id
    );

  elsif p_decision='paid' then
    update public.wallet_accounts
       set reserved_atomic=reserved_atomic-v.amount_atomic,
           updated_at=now()
     where user_id=v.user_id and currency=v.currency
     returning * into w;

    insert into public.wallet_ledger(
      user_id,currency,entry_type,amount_atomic,available_after,reserved_after,
      reference_type,reference_id,idempotency_key,actor_user_id
    ) values (
      v.user_id,v.currency,'withdrawal_paid',-v.amount_atomic,
      w.available_atomic,w.reserved_atomic,'withdrawal',v.id,
      'withdrawal-paid:'||v.id,p_actor_id
    );
  end if;

  update public.withdrawal_requests
     set status=p_decision,
         review_reason=case when p_decision='paid' then review_reason else nullif(btrim(p_reason),'') end,
         reviewed_by=p_actor_id,
         reviewed_at=case when p_decision='paid' then reviewed_at else now() end,
         paid_at=case when p_decision='paid' then now() else paid_at end,
         updated_at=now()
   where id=v.id
   returning * into v;

  insert into public.admin_audit_log(
    actor_user_id,target_user_id,action,entity_type,entity_id,details
  ) values (
    p_actor_id,v.user_id,'withdrawal.'||p_decision,'withdrawal',v.id::text,
    jsonb_build_object(
      'reference_no',v.reference_no,'amount_atomic',v.amount_atomic,
      'fee_atomic',v.fee_atomic,'currency',v.currency,'reason',p_reason
    )
  );

  return jsonb_build_object('id',v.id,'reference_no',v.reference_no,'status',v.status);
end;
$function$;

revoke all on function public.financial_review_withdrawal(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.financial_review_withdrawal(uuid,uuid,text,text) to service_role;

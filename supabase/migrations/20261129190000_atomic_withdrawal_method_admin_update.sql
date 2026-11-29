-- Migration 019: make Admin withdrawal-method configuration and audit atomic.
-- The trusted financial Edge Function calls this service-role-only RPC after validating Admin claims.

begin;

create or replace function public.financial_admin_update_withdrawal_method(
  p_method_id text,
  p_actor_id uuid,
  p_withdrawal_min_amount_atomic bigint,
  p_withdrawal_max_amount_atomic bigint,
  p_withdrawal_fee_atomic bigint,
  p_withdrawal_enabled boolean,
  p_logo_url text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v public.financial_payment_methods%rowtype;
begin
  if p_method_id is null or length(btrim(p_method_id)) not between 1 and 40
     or p_actor_id is null
     or p_withdrawal_min_amount_atomic is null or p_withdrawal_min_amount_atomic <= 0
     or p_withdrawal_max_amount_atomic is null
     or p_withdrawal_max_amount_atomic < p_withdrawal_min_amount_atomic
     or p_withdrawal_fee_atomic is null or p_withdrawal_fee_atomic < 0
     or p_withdrawal_fee_atomic >= p_withdrawal_min_amount_atomic
     or p_withdrawal_enabled is null then
    raise exception 'invalid_withdrawal_configuration';
  end if;

  if p_logo_url is not null and p_logo_url !~ '^https://[^[:space:]]+$' then
    raise exception 'invalid_logo_url';
  end if;

  update public.financial_payment_methods
     set withdrawal_min_amount_atomic = p_withdrawal_min_amount_atomic,
         withdrawal_max_amount_atomic = p_withdrawal_max_amount_atomic,
         withdrawal_fee_atomic = p_withdrawal_fee_atomic,
         withdrawal_enabled = p_withdrawal_enabled,
         logo_url = p_logo_url,
         updated_at = now()
   where id = p_method_id
   returning * into v;

  if not found then raise exception 'payment_method_not_found'; end if;

  insert into public.admin_audit_log(
    actor_user_id,action,entity_type,entity_id,details
  ) values (
    p_actor_id,'financial.withdrawal_method.update','financial_payment_method',p_method_id,
    jsonb_build_object(
      'currency',v.currency,'method_name',v.method_name,
      'withdrawal_min_amount_atomic',v.withdrawal_min_amount_atomic,
      'withdrawal_max_amount_atomic',v.withdrawal_max_amount_atomic,
      'withdrawal_fee_atomic',v.withdrawal_fee_atomic,
      'withdrawal_enabled',v.withdrawal_enabled,'logo_url',v.logo_url
    )
  );

  return jsonb_build_object(
    'id',v.id,'currency',v.currency,'method_name',v.method_name,
    'logo_url',v.logo_url,
    'withdrawal_min_amount_atomic',v.withdrawal_min_amount_atomic,
    'withdrawal_max_amount_atomic',v.withdrawal_max_amount_atomic,
    'withdrawal_fee_atomic',v.withdrawal_fee_atomic,
    'withdrawal_enabled',v.withdrawal_enabled
  );
end;
$function$;

revoke all on function public.financial_admin_update_withdrawal_method(text,uuid,bigint,bigint,bigint,boolean,text)
  from public, anon, authenticated;
grant execute on function public.financial_admin_update_withdrawal_method(text,uuid,bigint,bigint,bigint,boolean,text)
  to service_role;

commit;

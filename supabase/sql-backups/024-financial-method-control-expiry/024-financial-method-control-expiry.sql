-- 024: tighten the additive method-control RPC.
-- Existing core financial SQL functions are intentionally not altered.
-- Scheduled disable MUST have an explicit future expiry; manual disable remains indefinite.
create or replace function public.financial_admin_control_methods(
  p_actor_id uuid,
  p_direction text,
  p_operation text,
  p_method_id text default null,
  p_until timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public'
as $function$
declare
  v_count integer := 0;
  v_mode text;
  v_details jsonb;
begin
  if p_actor_id is null
     or p_direction is distinct from 'deposit' and p_direction is distinct from 'withdrawal'
     or p_operation is null
     or p_operation not in ('enable_all','disable_all','temporary_disable_all',
                            'enable_one','disable_one','temporary_disable_one','enable_only_one') then
    raise exception 'invalid_method_control_operation';
  end if;

  if p_operation in ('enable_one','disable_one','temporary_disable_one','enable_only_one')
     and (p_method_id is null or length(btrim(p_method_id)) not between 1 and 40) then
    raise exception 'invalid_method_id';
  end if;

  if p_operation in ('temporary_disable_all','temporary_disable_one') then
    if p_until is null or p_until <= now() or p_until > now() + interval '365 days' then
      raise exception 'invalid_temporary_disable_until';
    end if;
  elsif p_until is not null then
    raise exception 'unexpected_temporary_disable_until';
  end if;

  if p_operation in ('enable_one','disable_one','temporary_disable_one','enable_only_one')
     and not exists (select 1 from public.financial_payment_methods where id = p_method_id) then
    raise exception 'payment_method_not_found';
  end if;

  v_mode := case
    when p_operation in ('enable_all','enable_one','enable_only_one') then 'enabled'
    when p_operation in ('disable_all','disable_one') then 'disabled'
    else 'temporary_disabled'
  end;

  if p_direction = 'deposit' then
    if p_operation = 'enable_only_one' then
      update public.financial_payment_methods
         set enabled = (id = p_method_id),
             deposit_control_mode = case when id = p_method_id then 'enabled' else 'disabled' end,
             deposit_disabled_until = null, updated_at = now();
    elsif p_operation in ('enable_all','disable_all','temporary_disable_all') then
      update public.financial_payment_methods
         set enabled = (v_mode <> 'disabled'),
             deposit_control_mode = v_mode,
             deposit_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now();
    else
      update public.financial_payment_methods
         set enabled = (v_mode <> 'disabled'),
             deposit_control_mode = v_mode,
             deposit_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now()
       where id = p_method_id;
    end if;
  else
    if p_operation = 'enable_only_one' then
      update public.financial_payment_methods
         set withdrawal_enabled = (id = p_method_id),
             withdrawal_control_mode = case when id = p_method_id then 'enabled' else 'disabled' end,
             withdrawal_disabled_until = null, updated_at = now();
    elsif p_operation in ('enable_all','disable_all','temporary_disable_all') then
      update public.financial_payment_methods
         set withdrawal_enabled = (v_mode <> 'disabled'),
             withdrawal_control_mode = v_mode,
             withdrawal_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now();
    else
      update public.financial_payment_methods
         set withdrawal_enabled = (v_mode <> 'disabled'),
             withdrawal_control_mode = v_mode,
             withdrawal_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now()
       where id = p_method_id;
    end if;
  end if;

  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'payment_method_not_found'; end if;

  v_details := jsonb_build_object(
    'direction',p_direction,'operation',p_operation,'method_id',p_method_id,
    'temporary_until',p_until,'affected_rows',v_count
  );
  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values (p_actor_id,'financial.method.bulk_control','financial_payment_method',
          coalesce(p_method_id,'ALL'),v_details);

  return jsonb_build_object('direction',p_direction,'operation',p_operation,
                            'method_id',p_method_id,'temporary_until',p_until,
                            'affected_rows',v_count);
end;
$function$;

revoke all on function public.financial_admin_control_methods(uuid,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.financial_admin_control_methods(uuid,text,text,text,timestamptz) to service_role;

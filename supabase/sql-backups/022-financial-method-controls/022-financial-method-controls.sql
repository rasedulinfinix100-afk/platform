-- Financial method global, per-method and temporary controls.
-- Scheduled temporary disables become effective automatically after expires_at.
alter table public.financial_payment_methods
  add column if not exists deposit_control_mode text not null default 'enabled',
  add column if not exists deposit_disabled_until timestamptz,
  add column if not exists withdrawal_control_mode text not null default 'enabled',
  add column if not exists withdrawal_disabled_until timestamptz;

alter table public.financial_payment_methods
  add constraint financial_payment_methods_deposit_control_mode_check
    check (deposit_control_mode in ('enabled','disabled','temporary_disabled')),
  add constraint financial_payment_methods_withdrawal_control_mode_check
    check (withdrawal_control_mode in ('enabled','disabled','temporary_disabled'));

update public.financial_payment_methods
set deposit_control_mode = case when enabled then 'enabled' else 'disabled' end,
    withdrawal_control_mode = case when withdrawal_enabled then 'enabled' else 'disabled' end
where true;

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
  if p_actor_id is null or p_direction not in ('deposit','withdrawal')
     or p_operation not in ('enable_all','disable_all','temporary_disable_all','enable_one','disable_one','temporary_disable_one','enable_only_one') then
    raise exception 'invalid_method_control_operation';
  end if;

  if p_operation in ('enable_one','disable_one','temporary_disable_one','enable_only_one')
     and (p_method_id is null or length(btrim(p_method_id)) not between 1 and 40) then
    raise exception 'invalid_method_id';
  end if;

  if p_operation in ('temporary_disable_all','temporary_disable_one')
     and p_until is not null and (p_until <= now() or p_until > now() + interval '365 days') then
    raise exception 'invalid_temporary_disable_until';
  end if;
  if p_operation not in ('temporary_disable_all','temporary_disable_one') and p_until is not null then
    raise exception 'unexpected_temporary_disable_until';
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
         set enabled = (v_mode <> 'disabled'), deposit_control_mode = v_mode,
             deposit_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now();
    else
      update public.financial_payment_methods
         set enabled = (v_mode <> 'disabled'), deposit_control_mode = v_mode,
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
         set withdrawal_enabled = (v_mode <> 'disabled'), withdrawal_control_mode = v_mode,
             withdrawal_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now();
    else
      update public.financial_payment_methods
         set withdrawal_enabled = (v_mode <> 'disabled'), withdrawal_control_mode = v_mode,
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

create index if not exists financial_payment_methods_deposit_control_idx
  on public.financial_payment_methods (enabled, deposit_control_mode, deposit_disabled_until);
create index if not exists financial_payment_methods_withdrawal_control_idx
  on public.financial_payment_methods (withdrawal_enabled, withdrawal_control_mode, withdrawal_disabled_until);

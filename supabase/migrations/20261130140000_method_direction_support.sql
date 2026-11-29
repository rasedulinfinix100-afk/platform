-- 025: explicitly model which payment directions each method supports.
-- This prevents a global enable from activating a withdrawal-only method for deposits.
alter table public.financial_payment_methods
  add column if not exists deposit_supported boolean not null default true,
  add column if not exists withdrawal_supported boolean not null default true;

update public.financial_payment_methods
   set deposit_supported = false
 where id = 'method-bdt-bank-transfer';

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
     or (p_direction is distinct from 'deposit' and p_direction is distinct from 'withdrawal')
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

  if p_operation in ('enable_one','disable_one','temporary_disable_one','enable_only_one') then
    if not exists (
      select 1 from public.financial_payment_methods m
       where m.id = p_method_id
         and case when p_direction = 'deposit' then m.deposit_supported else m.withdrawal_supported end
    ) then
      raise exception 'payment_method_not_supported_for_direction';
    end if;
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
             deposit_disabled_until = null, updated_at = now()
       where deposit_supported = true;
    elsif p_operation in ('enable_all','disable_all','temporary_disable_all') then
      update public.financial_payment_methods
         set enabled = (v_mode <> 'disabled'),
             deposit_control_mode = v_mode,
             deposit_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now()
       where deposit_supported = true;
    else
      update public.financial_payment_methods
         set enabled = (v_mode <> 'disabled'),
             deposit_control_mode = v_mode,
             deposit_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now()
       where id = p_method_id and deposit_supported = true;
    end if;
  else
    if p_operation = 'enable_only_one' then
      update public.financial_payment_methods
         set withdrawal_enabled = (id = p_method_id),
             withdrawal_control_mode = case when id = p_method_id then 'enabled' else 'disabled' end,
             withdrawal_disabled_until = null, updated_at = now()
       where withdrawal_supported = true;
    elsif p_operation in ('enable_all','disable_all','temporary_disable_all') then
      update public.financial_payment_methods
         set withdrawal_enabled = (v_mode <> 'disabled'),
             withdrawal_control_mode = v_mode,
             withdrawal_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now()
       where withdrawal_supported = true;
    else
      update public.financial_payment_methods
         set withdrawal_enabled = (v_mode <> 'disabled'),
             withdrawal_control_mode = v_mode,
             withdrawal_disabled_until = case when v_mode = 'temporary_disabled' then p_until else null end,
             updated_at = now()
       where id = p_method_id and withdrawal_supported = true;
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

create or replace function public.financial_enforce_method_control()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog','public'
as $function$
declare
  v_method public.financial_payment_methods%rowtype;
  v_direction text;
begin
  v_direction := case when tg_table_name = 'deposit_requests' then 'deposit' else 'withdrawal' end;
  select * into v_method
    from public.financial_payment_methods
   where id = new.payment_method and currency = new.currency
   for share;
  if not found then
    raise exception 'payment_method_unavailable';
  end if;

  if v_direction = 'deposit' then
    if not v_method.deposit_supported then
      raise exception 'payment_method_not_supported_for_deposit';
    end if;
    if not v_method.enabled
       or v_method.deposit_control_mode = 'disabled'
       or (v_method.deposit_control_mode = 'temporary_disabled'
           and (v_method.deposit_disabled_until is null or v_method.deposit_disabled_until > now())) then
      raise exception 'payment_method_temporarily_unavailable';
    end if;
  else
    if not v_method.withdrawal_supported then
      raise exception 'payment_method_not_supported_for_withdrawal';
    end if;
    if not v_method.withdrawal_enabled
       or v_method.withdrawal_control_mode = 'disabled'
       or (v_method.withdrawal_control_mode = 'temporary_disabled'
           and (v_method.withdrawal_disabled_until is null or v_method.withdrawal_disabled_until > now())) then
      raise exception 'withdrawal_method_temporarily_unavailable';
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function public.financial_admin_control_methods(uuid,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.financial_admin_control_methods(uuid,text,text,text,timestamptz) to service_role;
revoke all on function public.financial_enforce_method_control() from public, anon, authenticated;

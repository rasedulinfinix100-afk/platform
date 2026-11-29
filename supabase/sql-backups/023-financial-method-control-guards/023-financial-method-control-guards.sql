-- Enforce method controls at the database boundary for every financial request path.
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
    if not v_method.enabled
       or v_method.deposit_control_mode = 'disabled'
       or (v_method.deposit_control_mode = 'temporary_disabled'
           and (v_method.deposit_disabled_until is null or v_method.deposit_disabled_until > now())) then
      raise exception 'payment_method_temporarily_unavailable';
    end if;
  else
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

drop trigger if exists financial_deposit_method_control_guard on public.deposit_requests;
create trigger financial_deposit_method_control_guard
before insert on public.deposit_requests
for each row execute function public.financial_enforce_method_control();

drop trigger if exists financial_withdrawal_method_control_guard on public.withdrawal_requests;
create trigger financial_withdrawal_method_control_guard
before insert on public.withdrawal_requests
for each row execute function public.financial_enforce_method_control();

revoke all on function public.financial_enforce_method_control() from public, anon, authenticated;

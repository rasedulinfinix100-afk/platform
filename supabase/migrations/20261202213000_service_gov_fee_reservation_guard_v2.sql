-- Service Gov Fee v2: enforce the fee gate before withdrawal funds are reserved.
-- Additive only: existing financial RPCs and the existing request trigger are unchanged.
create or replace function public.service_gov_fee_wallet_reservation_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_enabled boolean;
  v_threshold bigint;
  v_bdt bigint := 0;
  v_usdt bigint := 0;
  v_rate numeric(18,6);
  v_total_bdt bigint;
  v_approved integer;
begin
  if new.reserved_atomic <= old.reserved_atomic
     or new.available_atomic >= old.available_atomic then
    return new;
  end if;

  -- Serialize each user's BDT/USDT reservation checks.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 20261202));

  select enabled, threshold_bdt_atomic
    into v_enabled, v_threshold
    from public.service_gov_fee_settings
   where singleton = true;

  if not coalesce(v_enabled, false) then
    return new;
  end if;

  -- BEFORE UPDATE exposes the pre-reservation available balance.
  if old.currency = 'BDT' then
    v_bdt := coalesce(old.available_atomic, 0);
    select coalesce(available_atomic, 0) into v_usdt
      from public.wallet_accounts
     where user_id = new.user_id and currency = 'USDT';
  elsif old.currency = 'USDT' then
    v_usdt := coalesce(old.available_atomic, 0);
    select coalesce(available_atomic, 0) into v_bdt
      from public.wallet_accounts
     where user_id = new.user_id and currency = 'BDT';
  else
    return new;
  end if;

  select h.rate_bdt_per_usdt
    into v_rate
    from public.currency_rate_settings s
    join public.currency_rate_history h on h.id = s.active_rate_id
   where s.singleton = true;

  if v_rate is null or v_rate <= 0 then
    raise exception 'service_gov_fee_exchange_rate_unavailable';
  end if;

  v_total_bdt := coalesce(v_bdt, 0)
    + round((coalesce(v_usdt, 0)::numeric / 1000000) * v_rate * 100)::bigint;

  if v_total_bdt < v_threshold then
    return new;
  end if;

  select count(*) into v_approved
    from public.service_gov_fee_payments
   where user_id = new.user_id
     and status = 'approved';

  if v_approved < 6 then
    raise exception 'service_gov_fee_payment_required';
  end if;

  return new;
end;
$$;

revoke all on function public.service_gov_fee_wallet_reservation_guard() from public, anon, authenticated;

drop trigger if exists trg_service_gov_fee_wallet_reservation_guard on public.wallet_accounts;
create trigger trg_service_gov_fee_wallet_reservation_guard
before update of available_atomic, reserved_atomic on public.wallet_accounts
for each row
execute function public.service_gov_fee_wallet_reservation_guard();

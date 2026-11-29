-- Migration 021: add private bank-transfer withdrawal details without changing legacy withdrawal RPCs.
-- Customer bank coordinates are stored separately and returned only through the admin-only Edge Function action.

begin;

create table if not exists public.withdrawal_bank_details (
  withdrawal_id uuid primary key
    references public.withdrawal_requests(id) on delete cascade,
  bank_name text not null
    check (length(btrim(bank_name)) between 2 and 100),
  account_holder_name text not null
    check (length(btrim(account_holder_name)) between 2 and 100),
  account_number text not null
    check (
      length(btrim(account_number)) between 6 and 34
      and btrim(account_number) ~ '^[0-9A-Za-z-]+$'
      and length(regexp_replace(btrim(account_number), '[^0-9]', '', 'g')) >= 6
    ),
  branch_name text not null
    check (length(btrim(branch_name)) between 2 and 100),
  routing_number text not null
    check (btrim(routing_number) ~ '^[0-9]{9}$'),
  account_type text not null
    check (account_type in ('Savings', 'Current', 'Other')),
  district text
    check (district is null or length(btrim(district)) between 2 and 80),
  created_at timestamptz not null default now()
);

alter table public.withdrawal_bank_details enable row level security;
revoke all on table public.withdrawal_bank_details from public, anon, authenticated;
grant select, insert on table public.withdrawal_bank_details to service_role;

comment on table public.withdrawal_bank_details is
  'Private destination details for bank-transfer withdrawals. Access only through the service-role financial Edge Function; never expose to customer history.';

insert into public.financial_payment_methods (
  id, currency, method_name, channel, network, receiving_destination,
  fee_atomic, min_amount_atomic, max_amount_atomic, enabled,
  withdrawal_min_amount_atomic, withdrawal_max_amount_atomic,
  withdrawal_fee_atomic, withdrawal_enabled
)
values (
  'method-bdt-bank-transfer', 'BDT', 'Bank Transfer', 'Bank Transfer', null,
  'Customer bank details are collected securely at withdrawal request time',
  0, 10000, 2500000, false,
  1000, 2500000, 0, true
)
on conflict (id) do nothing;

create or replace function public.financial_create_bank_withdrawal(
  p_user_id uuid,
  p_currency text,
  p_amount_atomic bigint,
  p_payment_method text,
  p_bank_name text,
  p_account_holder_name text,
  p_account_number text,
  p_branch_name text,
  p_routing_number text,
  p_account_type text,
  p_district text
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
  if p_user_id is null or p_currency is distinct from 'BDT'
     or p_amount_atomic is null or p_amount_atomic <= 0
     or p_payment_method is distinct from 'method-bdt-bank-transfer' then
    raise exception 'invalid_bank_withdrawal_request';
  end if;

  if length(btrim(coalesce(p_bank_name, ''))) not between 2 and 100
     or length(btrim(coalesce(p_account_holder_name, ''))) not between 2 and 100
     or length(btrim(coalesce(p_account_number, ''))) not between 6 and 34
     or btrim(p_account_number) !~ '^[0-9A-Za-z-]+$'
     or length(regexp_replace(btrim(p_account_number), '[^0-9]', '', 'g')) < 6
     or length(btrim(coalesce(p_branch_name, ''))) not between 2 and 100
     or btrim(coalesce(p_routing_number, '')) !~ '^[0-9]{9}$'
     or p_account_type not in ('Savings', 'Current', 'Other')
     or (p_district is not null and length(btrim(p_district)) not between 2 and 80) then
    raise exception 'invalid_bank_account_details';
  end if;

  select * into v_method
    from public.financial_payment_methods
   where id = p_payment_method
     and currency = 'BDT'
     and withdrawal_enabled = true
   for share;

  if not found then raise exception 'withdrawal_method_unavailable'; end if;

  if p_amount_atomic < v_method.withdrawal_min_amount_atomic
     or p_amount_atomic > v_method.withdrawal_max_amount_atomic then
    raise exception 'withdrawal_amount_out_of_range';
  end if;

  insert into public.wallet_accounts(user_id, currency)
  values (p_user_id, 'BDT')
  on conflict do nothing;

  select * into v_wallet
    from public.wallet_accounts
   where user_id = p_user_id and currency = 'BDT'
   for update;

  v_fee := v_method.withdrawal_fee_atomic;
  if v_wallet.available_atomic < p_amount_atomic + v_fee then
    raise exception 'insufficient_available_balance';
  end if;

  update public.wallet_accounts
     set available_atomic = available_atomic - p_amount_atomic - v_fee,
         reserved_atomic = reserved_atomic + p_amount_atomic,
         updated_at = now()
   where user_id = p_user_id and currency = 'BDT'
   returning * into v_wallet;

  insert into public.withdrawal_requests (
    reference_no, user_id, currency, amount_atomic, fee_atomic,
    payment_method, payment_channel, network, destination_account
  )
  values (
    public.financial_create_reference('WDR'), p_user_id, 'BDT',
    p_amount_atomic, v_fee, p_payment_method, v_method.channel, null, 'Bank Transfer'
  )
  returning * into v_row;

  insert into public.withdrawal_bank_details (
    withdrawal_id, bank_name, account_holder_name, account_number,
    branch_name, routing_number, account_type, district
  )
  values (
    v_row.id, btrim(p_bank_name), btrim(p_account_holder_name), btrim(p_account_number),
    btrim(p_branch_name), btrim(p_routing_number), p_account_type,
    nullif(btrim(p_district), '')
  );

  insert into public.wallet_ledger (
    user_id, currency, entry_type, amount_atomic, available_after, reserved_after,
    reference_type, reference_id, idempotency_key, actor_user_id
  )
  values (
    p_user_id, 'BDT', 'withdrawal_reserve', -(p_amount_atomic + v_fee),
    v_wallet.available_atomic, v_wallet.reserved_atomic, 'withdrawal', v_row.id,
    'withdrawal-reserve:' || v_row.id, p_user_id
  );

  return jsonb_build_object(
    'id', v_row.id,
    'reference_no', v_row.reference_no,
    'status', v_row.status,
    'available_atomic', v_wallet.available_atomic,
    'reserved_atomic', v_wallet.reserved_atomic
  );
end;
$function$;

revoke all on function public.financial_create_bank_withdrawal(
  uuid, text, bigint, text, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.financial_create_bank_withdrawal(
  uuid, text, bigint, text, text, text, text, text, text, text, text
) to service_role;

commit;

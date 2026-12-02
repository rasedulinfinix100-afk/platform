-- USDT test-data cleanup. Exact pre-delete row snapshots are retained in a locked archive schema.
-- Scope is limited to the confirmed test records and their dependent ticket rows.
-- BDT rows, draw records, shared rate history, and shared SQL functions are not modified.

begin;

create schema if not exists usdt_retirement_archive;
revoke all on schema usdt_retirement_archive from public, anon, authenticated;

create table if not exists usdt_retirement_archive.test_data_20261202 (
  id bigint generated always as identity primary key,
  captured_at timestamptz not null default now(),
  source_table text not null,
  source_key text not null,
  row_data jsonb not null
);
revoke all on all tables in schema usdt_retirement_archive from public, anon, authenticated;

do $$
declare
  v_user constant uuid := 'aa3e1a19-c944-4c93-b916-adf5d23dc9b1';
  v_deposit constant uuid := 'a8eb9e0c-5c16-4f3c-bd3e-b8c975634cfc';
  v_purchase_1 constant uuid := '3be21766-284b-4dc6-9631-e2be7929ffa1';
  v_purchase_2 constant uuid := 'fc3a44fc-4c0b-4a96-8a6e-2ea0fc2d1f4d';
  v_expected integer;
begin
  -- Fail closed if the exact confirmed test records have changed since the audit.
  if not exists (
    select 1 from public.deposit_requests
    where id=v_deposit and user_id=v_user and currency='USDT'
      and amount_atomic=100000000 and status='approved'
  ) then
    raise exception 'Safety check failed: confirmed test USDT deposit does not match audit baseline';
  end if;

  if not exists (
    select 1 from public.wallet_accounts
    where user_id=v_user and currency='USDT'
      and available_atomic=99677420 and reserved_atomic=0
  ) then
    raise exception 'Safety check failed: confirmed test USDT wallet balance does not match audit baseline';
  end if;

  if (select count(*) from public.ticket_purchases
      where id in (v_purchase_1,v_purchase_2) and user_id=v_user
        and charged_currency='USDT' and charged_amount_atomic=161290) <> 2 then
    raise exception 'Safety check failed: test USDT purchases do not match audit baseline';
  end if;

  if exists (select 1 from public.ticket_winners where purchase_id in (v_purchase_1,v_purchase_2)) then
    raise exception 'Safety check failed: a test purchase is linked to a winner; refusing deletion';
  end if;

  if exists (select 1 from public.withdrawal_requests where currency='USDT') then
    raise exception 'Safety check failed: USDT withdrawal request exists; refusing broad cleanup';
  end if;

  -- Snapshot exact targeted rows before deletion for rollback/audit.
  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'wallet_accounts', user_id::text, to_jsonb(t)
  from public.wallet_accounts t where currency='USDT';

  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'wallet_ledger', id::text, to_jsonb(t)
  from public.wallet_ledger t where currency='USDT';

  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'deposit_requests', id::text, to_jsonb(t)
  from public.deposit_requests t where id=v_deposit and currency='USDT';

  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'ticket_purchases', id::text, to_jsonb(t)
  from public.ticket_purchases t where id in (v_purchase_1,v_purchase_2);

  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'ticket_purchase_ledger', id::text, to_jsonb(t)
  from public.ticket_purchase_ledger t where purchase_id in (v_purchase_1,v_purchase_2) and currency='USDT';

  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'ticket_issues', id::text, to_jsonb(t)
  from public.ticket_issues t where purchase_id in (v_purchase_1,v_purchase_2);

  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'ticket_purchase_numbers', id::text, to_jsonb(t)
  from public.ticket_purchase_numbers t where purchase_id in (v_purchase_1,v_purchase_2);

  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'ticket_registry', id::text, to_jsonb(t)
  from public.ticket_registry t where purchase_id in (v_purchase_1,v_purchase_2);

  insert into usdt_retirement_archive.test_data_20261202(source_table,source_key,row_data)
  select 'financial_payment_methods', id, to_jsonb(t)
  from public.financial_payment_methods t where id='method-usdt-usdt-bep20' and currency='USDT';

  -- Delete dependent rows first; leave the shared draw, profile, and rate-history records intact.
  delete from public.ticket_registry where purchase_id in (v_purchase_1,v_purchase_2);
  delete from public.ticket_purchase_numbers where purchase_id in (v_purchase_1,v_purchase_2);
  delete from public.ticket_issues where purchase_id in (v_purchase_1,v_purchase_2);
  delete from public.ticket_purchase_ledger where purchase_id in (v_purchase_1,v_purchase_2) and currency='USDT';
  delete from public.ticket_purchases where id in (v_purchase_1,v_purchase_2) and charged_currency='USDT';

  delete from public.wallet_ledger
  where id=18 and user_id=v_user and currency='USDT'
    and reference_type='deposit' and reference_id=v_deposit;

  delete from public.deposit_requests where id=v_deposit and user_id=v_user and currency='USDT';
  delete from public.wallet_accounts where currency='USDT';
  delete from public.financial_payment_methods where id='method-usdt-usdt-bep20' and currency='USDT';

  -- Postconditions: no operational USDT rows remain in the scoped tables.
  if exists (select 1 from public.wallet_accounts where currency='USDT')
     or exists (select 1 from public.wallet_ledger where currency='USDT')
     or exists (select 1 from public.deposit_requests where currency='USDT')
     or exists (select 1 from public.withdrawal_requests where currency='USDT')
     or exists (select 1 from public.ticket_purchases where charged_currency='USDT')
     or exists (select 1 from public.ticket_purchase_ledger where currency='USDT')
     or exists (select 1 from public.ticket_winners where prize_currency='USDT')
     or exists (select 1 from public.service_gov_fee_payments where payment_currency='USDT')
     or exists (select 1 from public.financial_payment_methods where currency='USDT') then
    raise exception 'Postcondition failed: scoped operational USDT data remains';
  end if;
end $$;

commit;

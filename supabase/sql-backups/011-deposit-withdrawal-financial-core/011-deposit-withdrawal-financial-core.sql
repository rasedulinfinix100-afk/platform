-- Deposit + Withdrawal financial core
-- No screenshot storage. Service-role-only tables and RPCs.
begin;

create table public.wallet_accounts (
  user_id uuid not null references auth.users(id) on delete restrict,
  currency text not null check (currency in ('BDT','USDT')),
  available_atomic bigint not null default 0 check (available_atomic >= 0),
  reserved_atomic bigint not null default 0 check (reserved_atomic >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, currency)
);

create table public.wallet_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete restrict,
  currency text not null check (currency in ('BDT','USDT')),
  entry_type text not null check (entry_type in ('deposit_credit','withdrawal_reserve','withdrawal_release','withdrawal_paid','admin_adjustment')),
  amount_atomic bigint not null check (amount_atomic <> 0),
  available_after bigint not null check (available_after >= 0),
  reserved_after bigint not null check (reserved_after >= 0),
  reference_type text not null check (reference_type in ('deposit','withdrawal','admin')),
  reference_id uuid,
  idempotency_key text not null unique,
  actor_user_id uuid references auth.users(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.deposit_requests (
  id uuid primary key default gen_random_uuid(),
  reference_no text not null unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  currency text not null check (currency in ('BDT','USDT')),
  amount_atomic bigint not null check (amount_atomic > 0),
  payment_method text not null,
  payment_channel text,
  network text,
  sender_number text,
  sender_wallet_address text,
  transaction_reference text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_reason text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint deposit_method_currency_check check (
    (currency='BDT' and network is null and sender_number is not null and sender_wallet_address is null and payment_channel is not null)
    or
    (currency='USDT' and network='BEP20' and sender_wallet_address is not null and sender_number is null and payment_channel is null)
  ),
  constraint deposit_transaction_reference_nonempty check (length(btrim(transaction_reference)) between 8 and 160)
);
create unique index deposit_external_tx_unique on public.deposit_requests(payment_method, coalesce(network,''), upper(transaction_reference));

create table public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  reference_no text not null unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  currency text not null check (currency in ('BDT','USDT')),
  amount_atomic bigint not null check (amount_atomic > 0),
  fee_atomic bigint not null default 0 check (fee_atomic >= 0 and fee_atomic < amount_atomic),
  payment_method text not null,
  payment_channel text,
  network text,
  destination_account text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','paid','cancelled')),
  review_reason text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint withdrawal_method_currency_check check (
    (currency='BDT' and network is null and payment_channel is not null)
    or
    (currency='USDT' and network='BEP20' and payment_channel is null)
  ),
  constraint withdrawal_destination_nonempty check (length(btrim(destination_account)) between 6 and 200)
);

create table public.financial_payment_methods (
  id text primary key,
  currency text not null check (currency in ('BDT','USDT')),
  method_name text not null,
  channel text,
  network text,
  receiving_destination text,
  fee_atomic bigint not null default 0 check (fee_atomic >= 0),
  min_amount_atomic bigint not null check (min_amount_atomic > 0),
  max_amount_atomic bigint not null check (max_amount_atomic >= min_amount_atomic),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint payment_method_config_shape check (
    (currency='BDT' and network is null and channel is not null)
    or (currency='USDT' and network='BEP20' and channel is null)
  )
);

create index wallet_ledger_user_created_idx on public.wallet_ledger(user_id, created_at desc);
create index deposit_user_created_idx on public.deposit_requests(user_id, created_at desc);
create index deposit_status_created_idx on public.deposit_requests(status, created_at desc);
create index withdrawal_user_created_idx on public.withdrawal_requests(user_id, created_at desc);
create index withdrawal_status_created_idx on public.withdrawal_requests(status, created_at desc);

alter table public.wallet_accounts enable row level security;
alter table public.wallet_ledger enable row level security;
alter table public.deposit_requests enable row level security;
alter table public.withdrawal_requests enable row level security;
alter table public.financial_payment_methods enable row level security;

revoke all on public.wallet_accounts, public.wallet_ledger, public.deposit_requests, public.withdrawal_requests, public.financial_payment_methods from public, anon, authenticated;
revoke all on sequence public.wallet_ledger_id_seq from public, anon, authenticated;
grant usage, select on sequence public.wallet_ledger_id_seq to service_role;

create or replace function public.financial_create_reference(p_prefix text)
returns text language plpgsql volatile
set search_path = pg_catalog, public
as $$
declare v_ref text;
begin
  if p_prefix not in ('DEP','WDR') then raise exception 'invalid_reference_prefix'; end if;
  v_ref := p_prefix || to_char(clock_timestamp() at time zone 'UTC','YYMMDD') || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  return v_ref;
end;
$$;

create or replace function public.financial_create_deposit(
  p_user_id uuid, p_currency text, p_amount_atomic bigint, p_payment_method text,
  p_payment_channel text, p_network text, p_sender_number text,
  p_sender_wallet_address text, p_transaction_reference text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_method public.financial_payment_methods%rowtype; v_row public.deposit_requests%rowtype;
begin
  if p_user_id is null or p_amount_atomic is null or p_amount_atomic <= 0 then raise exception 'invalid_request'; end if;
  select * into v_method from public.financial_payment_methods
   where id=p_payment_method and currency=p_currency and enabled=true for share;
  if not found then raise exception 'payment_method_unavailable'; end if;
  if p_amount_atomic < v_method.min_amount_atomic or p_amount_atomic > v_method.max_amount_atomic then raise exception 'amount_out_of_range'; end if;
  if p_currency='BDT' and (p_payment_channel is distinct from v_method.channel or p_sender_number is null or p_sender_wallet_address is not null or p_network is not null) then raise exception 'invalid_local_payment_details'; end if;
  if p_currency='USDT' and (p_network is distinct from 'BEP20' or p_network is distinct from v_method.network or p_sender_wallet_address is null or p_sender_number is not null or p_payment_channel is not null) then raise exception 'invalid_crypto_payment_details'; end if;
  if length(btrim(coalesce(p_transaction_reference,''))) not between 8 and 160 then raise exception 'invalid_transaction_reference'; end if;
  insert into public.deposit_requests(reference_no,user_id,currency,amount_atomic,payment_method,payment_channel,network,sender_number,sender_wallet_address,transaction_reference)
  values(public.financial_create_reference('DEP'),p_user_id,p_currency,p_amount_atomic,p_payment_method,p_payment_channel,p_network,nullif(btrim(p_sender_number),''),nullif(btrim(p_sender_wallet_address),''),upper(btrim(p_transaction_reference)))
  returning * into v_row;
  return jsonb_build_object('id',v_row.id,'reference_no',v_row.reference_no,'status',v_row.status,'created_at',v_row.created_at);
exception when unique_violation then raise exception 'duplicate_transaction_reference';
end;
$$;

create or replace function public.financial_create_withdrawal(
  p_user_id uuid, p_currency text, p_amount_atomic bigint, p_payment_method text,
  p_payment_channel text, p_network text, p_destination_account text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_method public.financial_payment_methods%rowtype; v_wallet public.wallet_accounts%rowtype; v_row public.withdrawal_requests%rowtype; v_fee bigint;
begin
  if p_user_id is null or p_amount_atomic is null or p_amount_atomic <= 0 then raise exception 'invalid_request'; end if;
  select * into v_method from public.financial_payment_methods where id=p_payment_method and currency=p_currency and enabled=true for share;
  if not found then raise exception 'payment_method_unavailable'; end if;
  if p_amount_atomic < v_method.min_amount_atomic or p_amount_atomic > v_method.max_amount_atomic then raise exception 'amount_out_of_range'; end if;
  if p_currency='BDT' and (p_payment_channel is distinct from v_method.channel or p_network is not null) then raise exception 'invalid_local_withdrawal_details'; end if;
  if p_currency='USDT' and (p_network is distinct from 'BEP20' or p_network is distinct from v_method.network or p_payment_channel is not null) then raise exception 'invalid_crypto_withdrawal_details'; end if;
  if length(btrim(coalesce(p_destination_account,''))) not between 6 and 200 then raise exception 'invalid_destination'; end if;
  insert into public.wallet_accounts(user_id,currency) values(p_user_id,p_currency) on conflict do nothing;
  select * into v_wallet from public.wallet_accounts where user_id=p_user_id and currency=p_currency for update;
  v_fee:=v_method.fee_atomic;
  if v_wallet.available_atomic < p_amount_atomic + v_fee then raise exception 'insufficient_available_balance'; end if;
  update public.wallet_accounts set available_atomic=available_atomic-p_amount_atomic-v_fee, reserved_atomic=reserved_atomic+p_amount_atomic, updated_at=now()
   where user_id=p_user_id and currency=p_currency returning * into v_wallet;
  insert into public.withdrawal_requests(reference_no,user_id,currency,amount_atomic,fee_atomic,payment_method,payment_channel,network,destination_account)
  values(public.financial_create_reference('WDR'),p_user_id,p_currency,p_amount_atomic,v_fee,p_payment_method,p_payment_channel,p_network,btrim(p_destination_account))
  returning * into v_row;
  insert into public.wallet_ledger(user_id,currency,entry_type,amount_atomic,available_after,reserved_after,reference_type,reference_id,idempotency_key,actor_user_id)
  values(p_user_id,p_currency,'withdrawal_reserve',-(p_amount_atomic+v_fee),v_wallet.available_atomic,v_wallet.reserved_atomic,'withdrawal',v_row.id,'withdrawal-reserve:'||v_row.id,p_user_id);
  return jsonb_build_object('id',v_row.id,'reference_no',v_row.reference_no,'status',v_row.status,'available_atomic',v_wallet.available_atomic,'reserved_atomic',v_wallet.reserved_atomic);
end;
$$;

create or replace function public.financial_review_deposit(
 p_deposit_id uuid, p_actor_id uuid, p_decision text, p_reason text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v public.deposit_requests%rowtype; w public.wallet_accounts%rowtype;
begin
 if p_decision not in ('approved','rejected') then raise exception 'invalid_decision'; end if;
 select * into v from public.deposit_requests where id=p_deposit_id for update;
 if not found or v.status<>'pending' then raise exception 'deposit_not_pending'; end if;
 if p_decision='approved' then
   insert into public.wallet_accounts(user_id,currency) values(v.user_id,v.currency) on conflict do nothing;
   select * into w from public.wallet_accounts where user_id=v.user_id and currency=v.currency for update;
   update public.wallet_accounts set available_atomic=available_atomic+v.amount_atomic,updated_at=now()
    where user_id=v.user_id and currency=v.currency returning * into w;
   insert into public.wallet_ledger(user_id,currency,entry_type,amount_atomic,available_after,reserved_after,reference_type,reference_id,idempotency_key,actor_user_id)
   values(v.user_id,v.currency,'deposit_credit',v.amount_atomic,w.available_atomic,w.reserved_atomic,'deposit',v.id,'deposit-credit:'||v.id,p_actor_id);
 end if;
 update public.deposit_requests set status=p_decision,review_reason=nullif(btrim(p_reason),''),reviewed_by=p_actor_id,reviewed_at=now(),updated_at=now() where id=v.id returning * into v;
 insert into public.admin_audit_log(actor_user_id,target_user_id,action,entity_type,entity_id,details)
 values(p_actor_id,v.user_id,'deposit.'||p_decision,'deposit',v.id::text,jsonb_build_object('reference_no',v.reference_no,'amount_atomic',v.amount_atomic,'currency',v.currency,'reason',p_reason));
 return jsonb_build_object('id',v.id,'reference_no',v.reference_no,'status',v.status);
end;
$$;

create or replace function public.financial_review_withdrawal(
 p_withdrawal_id uuid, p_actor_id uuid, p_decision text, p_reason text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v public.withdrawal_requests%rowtype; w public.wallet_accounts%rowtype;
begin
 if p_decision not in ('approved','rejected','paid') then raise exception 'invalid_decision'; end if;
 select * into v from public.withdrawal_requests where id=p_withdrawal_id for update;
 if not found then raise exception 'withdrawal_not_found'; end if;
 if (p_decision in ('approved','rejected') and v.status<>'pending') or (p_decision='paid' and v.status<>'approved') then raise exception 'invalid_withdrawal_transition'; end if;
 select * into w from public.wallet_accounts where user_id=v.user_id and currency=v.currency for update;
 if p_decision='rejected' then
   update public.wallet_accounts set available_atomic=available_atomic+v.amount_atomic+v.fee_atomic,reserved_atomic=reserved_atomic-v.amount_atomic,updated_at=now()
    where user_id=v.user_id and currency=v.currency returning * into w;
   insert into public.wallet_ledger(user_id,currency,entry_type,amount_atomic,available_after,reserved_after,reference_type,reference_id,idempotency_key,actor_user_id)
   values(v.user_id,v.currency,'withdrawal_release',v.amount_atomic+v.fee_atomic,w.available_atomic,w.reserved_atomic,'withdrawal',v.id,'withdrawal-release:'||v.id,p_actor_id);
 elsif p_decision='paid' then
   update public.wallet_accounts set reserved_atomic=reserved_atomic-v.amount_atomic,updated_at=now()
    where user_id=v.user_id and currency=v.currency returning * into w;
   insert into public.wallet_ledger(user_id,currency,entry_type,amount_atomic,available_after,reserved_after,reference_type,reference_id,idempotency_key,actor_user_id)
   values(v.user_id,v.currency,'withdrawal_paid',-v.amount_atomic,w.available_atomic,w.reserved_atomic,'withdrawal',v.id,'withdrawal-paid:'||v.id,p_actor_id);
 end if;
 update public.withdrawal_requests set status=p_decision,review_reason=case when p_decision='paid' then review_reason else nullif(btrim(p_reason),'') end,reviewed_by=p_actor_id,reviewed_at=case when p_decision='paid' then reviewed_at else now() end,paid_at=case when p_decision='paid' then now() else paid_at end,updated_at=now() where id=v.id returning * into v;
 insert into public.admin_audit_log(actor_user_id,target_user_id,action,entity_type,entity_id,details)
 values(p_actor_id,v.user_id,'withdrawal.'||p_decision,'withdrawal',v.id::text,jsonb_build_object('reference_no',v.reference_no,'amount_atomic',v.amount_atomic,'fee_atomic',v.fee_atomic,'currency',v.currency,'reason',p_reason));
 return jsonb_build_object('id',v.id,'reference_no',v.reference_no,'status',v.status);
end;
$$;

create or replace function public.financial_get_wallet(p_user_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
 insert into public.wallet_accounts(user_id,currency) values(p_user_id,'BDT'),(p_user_id,'USDT') on conflict do nothing;
 return coalesce((select jsonb_agg(jsonb_build_object('currency',currency,'available_atomic',available_atomic,'reserved_atomic',reserved_atomic) order by currency) from public.wallet_accounts where user_id=p_user_id),'[]'::jsonb);
end;
$$;

revoke all on function public.financial_create_reference(text) from public, anon, authenticated;
revoke all on function public.financial_create_deposit(uuid,text,bigint,text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.financial_create_withdrawal(uuid,text,bigint,text,text,text,text) from public, anon, authenticated;
revoke all on function public.financial_review_deposit(uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.financial_review_withdrawal(uuid,uuid,text,text) from public, anon, authenticated;
revoke all on function public.financial_get_wallet(uuid) from public, anon, authenticated;
grant execute on function public.financial_create_reference(text) to service_role;
grant execute on function public.financial_create_deposit(uuid,text,bigint,text,text,text,text,text,text) to service_role;
grant execute on function public.financial_create_withdrawal(uuid,text,bigint,text,text,text,text) to service_role;
grant execute on function public.financial_review_deposit(uuid,uuid,text,text) to service_role;
grant execute on function public.financial_review_withdrawal(uuid,uuid,text,text) to service_role;
grant execute on function public.financial_get_wallet(uuid) to service_role;

commit;

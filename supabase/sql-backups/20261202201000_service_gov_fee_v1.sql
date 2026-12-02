-- Service Gov Fee: additive schema and withdrawal guard. Existing functions are not modified.
create table if not exists public.service_gov_fee_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  threshold_bdt_atomic bigint not null default 5000000 check (threshold_bdt_atomic >= 0),
  lottery_fee_percent numeric(8,4) not null default 0 check (lottery_fee_percent between 0 and 100),
  maintenance_fee_percent numeric(8,4) not null default 0 check (maintenance_fee_percent between 0 and 100),
  network_fee_percent numeric(8,4) not null default 0 check (network_fee_percent between 0 and 100),
  team_cost_percent numeric(8,4) not null default 0 check (team_cost_percent between 0 and 100),
  transfer_handling_percent numeric(8,4) not null default 0 check (transfer_handling_percent between 0 and 100),
  ticket_management_percent numeric(8,4) not null default 0 check (ticket_management_percent between 0 and 100),
  terms_version text not null default '1',
  terms_content text not null default 'Please review the Service Gov Fee terms and conditions before continuing.',
  bank_label text not null default 'Bank',
  bank_destination text not null default '',
  bkash1_label text not null default 'bKash 1',
  bkash1_destination text not null default '',
  bkash2_label text not null default 'bKash 2',
  bkash2_destination text not null default '',
  bkash3_label text not null default 'bKash 3',
  bkash3_destination text not null default '',
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.service_gov_fee_settings(singleton) values (true) on conflict (singleton) do nothing;

create table if not exists public.service_gov_fee_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null,
  accepted_at timestamptz not null default now(),
  unique(user_id, terms_version)
);

create table if not exists public.service_gov_fee_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fee_key text not null check (fee_key in ('lottery','maintenance','network','team','transfer_handling','ticket_management')),
  fee_label text not null,
  fee_percent numeric(8,4) not null check (fee_percent between 0 and 100),
  fee_amount_bdt_atomic bigint not null check (fee_amount_bdt_atomic >= 0),
  balance_bdt_atomic_snapshot bigint not null,
  usdt_rate_snapshot numeric(18,6) not null,
  payment_method text check (payment_method in ('bank','bkash1','bkash2','bkash3')),
  proof_path text,
  status text not null default 'unpaid' check (status in ('unpaid','pending','approved','rejected')),
  review_reason text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, fee_key)
);
create index if not exists service_gov_fee_payments_user_status_idx on public.service_gov_fee_payments(user_id,status);

alter table public.service_gov_fee_settings enable row level security;
alter table public.service_gov_fee_acceptances enable row level security;
alter table public.service_gov_fee_payments enable row level security;
revoke all on public.service_gov_fee_settings, public.service_gov_fee_acceptances, public.service_gov_fee_payments from anon, authenticated;
grant all on public.service_gov_fee_settings, public.service_gov_fee_acceptances, public.service_gov_fee_payments to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('service-gov-fee-proofs','service-gov-fee-proofs',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.service_gov_fee_withdrawal_guard()
returns trigger
language plpgsql
security definer
set search_path = public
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
  select enabled, threshold_bdt_atomic into v_enabled,v_threshold
  from public.service_gov_fee_settings where singleton = true;
  if not coalesce(v_enabled,false) then return new; end if;

  select coalesce(available_atomic,0) into v_bdt
  from public.wallet_accounts where user_id = new.user_id and currency = 'BDT';
  select coalesce(available_atomic,0) into v_usdt
  from public.wallet_accounts where user_id = new.user_id and currency = 'USDT';
  select h.rate_bdt_per_usdt into v_rate
  from public.currency_rate_settings s
  join public.currency_rate_history h on h.id = s.active_rate_id
  where s.singleton = true;
  if v_rate is null or v_rate <= 0 then
    raise exception 'service_gov_fee_exchange_rate_unavailable';
  end if;
  v_total_bdt := coalesce(v_bdt,0) + round((coalesce(v_usdt,0)::numeric / 1000000) * v_rate * 100)::bigint;
  if v_total_bdt < v_threshold then return new; end if;

  select count(*) into v_approved
  from public.service_gov_fee_payments
  where user_id = new.user_id and status = 'approved';
  if v_approved < 6 then
    raise exception 'service_gov_fee_payment_required';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_service_gov_fee_withdrawal_guard on public.withdrawal_requests;
create trigger trg_service_gov_fee_withdrawal_guard
before insert on public.withdrawal_requests
for each row execute function public.service_gov_fee_withdrawal_guard();

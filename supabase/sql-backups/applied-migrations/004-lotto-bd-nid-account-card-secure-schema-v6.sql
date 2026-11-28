-- Lotto BD applied migration backup
-- Version: 20261128162652
-- Name: lotto_bd_nid_account_card_secure_schema_v6
-- Project: vdmvgafybznsdyfartfo
-- Source: exact statements recorded in supabase_migrations.schema_migrations
-- Status: ALREADY APPLIED. Recovery copy only; NEVER re-run on production.

begin;

alter table public.profile_verifications
  add column if not exists nid_full_name text,
  add column if not exists nid_father_name text,
  add column if not exists nid_mother_name text,
  add column if not exists nid_date_of_birth date,
  add column if not exists nid_district text,
  add column if not exists nid_full_address text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profile_verifications'::regclass
      and conname = 'profile_verifications_nid_details_complete_check'
  ) then
    alter table public.profile_verifications
      add constraint profile_verifications_nid_details_complete_check
      check (
        (nid_full_name is null and nid_father_name is null and nid_mother_name is null
         and nid_date_of_birth is null and nid_district is null and nid_full_address is null)
        or
        (nullif(btrim(nid_full_name), '') is not null
         and nullif(btrim(nid_father_name), '') is not null
         and nullif(btrim(nid_mother_name), '') is not null
         and nid_date_of_birth is not null
         and nullif(btrim(nid_district), '') is not null
         and nullif(btrim(nid_full_address), '') is not null)
      );
  end if;
end $$;

create table if not exists public.nid_approved_details (
  user_id uuid primary key references auth.users(id) on delete cascade,
  verification_id uuid not null unique references public.profile_verifications(id),
  nid_full_name text not null,
  nid_father_name text not null,
  nid_mother_name text not null,
  nid_date_of_birth date not null,
  nid_district text not null,
  nid_full_address text not null,
  document_path text not null,
  verified_at timestamptz not null default now(),
  verified_by uuid references auth.users(id)
);

alter table public.nid_approved_details enable row level security;
revoke all on table public.nid_approved_details from public, anon, authenticated;
grant select, insert, update, delete on table public.nid_approved_details to service_role;

create table if not exists public.account_cards (
  user_id uuid primary key references auth.users(id) on delete cascade,
  card_number text not null unique check (card_number ~ '^[0-9]{16}$'),
  pin_ciphertext text not null check (length(pin_ciphertext) > 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.account_cards enable row level security;
revoke all on table public.account_cards from public, anon, authenticated;
grant select, insert, update, delete on table public.account_cards to service_role;

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id),
  target_user_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from public, anon, authenticated;
grant select, insert on table public.admin_audit_log to service_role;
grant usage, select on sequence public.admin_audit_log_id_seq to service_role;

commit;

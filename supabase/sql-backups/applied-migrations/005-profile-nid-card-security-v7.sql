-- Lotto BD applied migration backup
-- Version: 20261128170143
-- Name: profile_nid_card_security_v7
-- Project: vdmvgafybznsdyfartfo
-- Source: exact statements recorded in supabase_migrations.schema_migrations
-- Status: ALREADY APPLIED. Recovery copy only; NEVER re-run on production.

begin;

revoke select on table public.profiles from authenticated;
revoke select (last_login_ip, last_login_browser, last_login_device_model)
  on table public.profiles from authenticated;
grant select (
  id, full_name, created_at, updated_at, mobile, email, email_verified,
  avatar_url, account_status, last_login_at
) on table public.profiles to authenticated;

revoke insert, update on table public.profiles from authenticated;
revoke insert (id, full_name) on table public.profiles from authenticated;
revoke update (full_name, email, avatar_url) on table public.profiles from authenticated;
grant insert (id, full_name) on table public.profiles to authenticated;
grant update (full_name, email, avatar_url) on table public.profiles to authenticated;

drop policy if exists "Users can submit own pending NID verification"
  on public.profile_verifications;
revoke insert, update, delete on table public.profile_verifications from authenticated;
grant select on table public.profile_verifications to authenticated;

revoke all on table public.account_cards from anon, authenticated;
revoke all on table public.nid_approved_details from anon, authenticated;
revoke all on table public.admin_audit_log from anon, authenticated;

commit;

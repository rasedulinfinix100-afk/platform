-- Contact email first-write lock and audited admin override.
-- Additive migration: does not alter or replace any existing SQL function.
begin;

create or replace function public.guard_profile_contact_email_change()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if old.email is distinct from new.email and current_user <> 'postgres' then
    raise exception 'Contact email changes must use the approved profile email functions.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_contact_email_guard on public.profiles;
create trigger profiles_contact_email_guard
before update of email on public.profiles
for each row execute function public.guard_profile_contact_email_change();

create function public.profile_set_contact_email(
  p_user_id uuid,
  p_email text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_email text := lower(btrim(p_email));
  v_updated integer;
begin
  if p_user_id is null or v_email is null or length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'A valid contact email is required.' using errcode = '22023';
  end if;

  update public.profiles
     set email = v_email, updated_at = now()
   where id = p_user_id and email is null;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

create function public.admin_update_contact_email(
  p_actor_id uuid,
  p_target_user_id uuid,
  p_email text,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_email text := lower(btrim(p_email));
  v_old_email text;
begin
  if p_actor_id is null or p_target_user_id is null or p_actor_id = p_target_user_id
     or length(btrim(coalesce(p_reason, ''))) < 5 or length(btrim(p_reason)) > 300
     or v_email is null or length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Valid target, email, and reason are required.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from auth.users u
     where u.id = p_actor_id and u.raw_app_meta_data ->> 'role' = 'admin'
  ) then
    raise exception 'Administrator authorization required.' using errcode = '42501';
  end if;

  select p.email into v_old_email
    from public.profiles p
   where p.id = p_target_user_id
   for update;
  if not found then
    raise exception 'Target profile not found.' using errcode = 'P0002';
  end if;
  if v_old_email is not distinct from v_email then
    raise exception 'The new email is the same as the current email.' using errcode = '22023';
  end if;

  update public.profiles
     set email = v_email, updated_at = now()
   where id = p_target_user_id;

  insert into public.admin_audit_log (
    actor_user_id, target_user_id, action, entity_type, entity_id, details
  ) values (
    p_actor_id, p_target_user_id, 'user.contact_email.update', 'profile',
    p_target_user_id::text,
    jsonb_build_object(
      'from_masked', case when v_old_email is null then null
        else left(split_part(v_old_email, '@', 1), 2) || '***@' || split_part(v_old_email, '@', 2) end,
      'to_masked', left(split_part(v_email, '@', 1), 2) || '***@' || split_part(v_email, '@', 2),
      'reason', btrim(p_reason)
    )
  );
  return true;
end;
$$;

alter function public.profile_set_contact_email(uuid, text) owner to postgres;
alter function public.admin_update_contact_email(uuid, uuid, text, text) owner to postgres;
alter function public.guard_profile_contact_email_change() owner to postgres;

revoke all on function public.profile_set_contact_email(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_update_contact_email(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.guard_profile_contact_email_change() from public, anon, authenticated;
grant execute on function public.profile_set_contact_email(uuid, text) to service_role;
grant execute on function public.admin_update_contact_email(uuid, uuid, text, text) to service_role;

commit;

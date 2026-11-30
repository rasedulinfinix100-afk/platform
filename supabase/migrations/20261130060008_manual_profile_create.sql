-- Add an independent, audited Manual Profile operation. Does not create a Winner row.
begin;

create function public.winner_admin_create_manual_profile(
  p_actor_user_id uuid,
  p_full_name text,
  p_mobile text,
  p_email text,
  p_profile_created_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile_id uuid;
  v_customer_id text;
  v_mobile text := nullif(btrim(coalesce(p_mobile, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if p_actor_user_id is null or not exists (
    select 1 from auth.users u
    where u.id = p_actor_user_id and u.raw_app_meta_data->>'role' = 'admin'
  ) then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  if p_full_name is null or length(btrim(p_full_name)) < 2 or length(btrim(p_full_name)) > 120 then
    raise exception 'invalid_full_name';
  end if;
  if v_mobile is not null and v_mobile !~ '^\+8801[3-9][0-9]{8}$' then
    raise exception 'invalid_mobile';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then
    raise exception 'invalid_email';
  end if;
  if p_profile_created_at is null then
    raise exception 'profile_created_at_required';
  end if;
  if v_mobile is not null and exists (
    select 1 from public.profiles p where p.mobile = v_mobile
  ) then
    raise exception 'duplicate_profile_mobile';
  end if;
  if v_email is not null and exists (
    select 1 from public.profiles p where lower(p.email) = v_email
  ) then
    raise exception 'duplicate_profile_email';
  end if;

  insert into public.profiles(
    id, auth_user_id, profile_source, full_name, mobile, email,
    account_status, created_at
  )
  values (
    gen_random_uuid(), null, 'manual', btrim(p_full_name), v_mobile, v_email,
    'active', p_profile_created_at
  )
  returning id, customer_id into v_profile_id, v_customer_id;

  insert into public.admin_audit_log(
    actor_user_id, target_user_id, action, entity_type, entity_id, details
  )
  values (
    p_actor_user_id, null, 'profile.manual.create', 'profile',
    v_profile_id::text,
    jsonb_build_object(
      'customer_id', v_customer_id,
      'profile_created_at', p_profile_created_at,
      'profile_source', 'manual'
    )
  );

  return jsonb_build_object(
    'profile_id', v_profile_id,
    'customer_id', v_customer_id,
    'profile_created_at', p_profile_created_at
  );
end;
$function$;

revoke all on function public.winner_admin_create_manual_profile(uuid,text,text,text,timestamptz)
  from public, anon, authenticated;
grant execute on function public.winner_admin_create_manual_profile(uuid,text,text,text,timestamptz)
  to service_role;

commit;

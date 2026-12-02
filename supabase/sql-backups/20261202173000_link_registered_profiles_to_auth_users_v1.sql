-- Link only registered profiles whose primary id is an existing Supabase Auth user.
-- Manual/admin-created profiles are intentionally excluded.
begin;

do $$
declare
  v_expected integer;
  v_updated integer;
begin
  select count(*) into v_expected
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.auth_user_id is null
    and p.profile_source = 'registered';

  if v_expected <> 1 then
    raise exception 'profile_auth_link_precondition_failed: expected 1 registered auth-linked profile, found %', v_expected;
  end if;

  update public.profiles p
  set auth_user_id = u.id
  from auth.users u
  where p.id = u.id
    and p.auth_user_id is null
    and p.profile_source = 'registered';

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'profile_auth_link_update_count_mismatch: expected 1, updated %', v_updated;
  end if;
end;
$$;

commit;

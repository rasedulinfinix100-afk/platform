-- Lotto BD — Admin NID verification edit RPC
-- Purpose: atomically update submitted NID fields, mirror approved records,
-- and write an audit entry in one database transaction.
-- Access: service_role only; the Edge Function validates the caller's
-- current Auth user and trusted app_metadata.role before invoking this RPC.
-- No table grants or RLS policies are changed by this script.

begin;

create or replace function public.admin_update_profile_verification(
  p_verification_id uuid,
  p_actor_id uuid,
  p_changes jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_status text;
  v_changed_fields text[];
  v_rows integer;
begin
  if p_verification_id is null or p_actor_id is null then
    raise exception 'Verification and actor IDs are required';
  end if;

  if p_reason is null or length(btrim(p_reason)) < 5 or length(btrim(p_reason)) > 300 then
    raise exception 'A reason between 5 and 300 characters is required';
  end if;

  if p_changes is null or jsonb_typeof(p_changes) <> 'object'
     or p_changes = '{}'::jsonb then
    raise exception 'At least one editable field is required';
  end if;

  if (p_changes - array[
    'nid_full_name',
    'nid_father_name',
    'nid_mother_name',
    'nid_date_of_birth',
    'nid_district',
    'nid_full_address'
  ]::text[]) <> '{}'::jsonb then
    raise exception 'Unsupported field in changes';
  end if;

  if exists (
    select 1
    from jsonb_each(p_changes) as item(key, value)
    where jsonb_typeof(item.value) <> 'string'
       or length(btrim(item.value #>> '{}')) = 0
  ) then
    raise exception 'Editable fields must contain non-empty text';
  end if;

  if (p_changes ? 'nid_full_name' and length(btrim(p_changes->>'nid_full_name')) > 150)
     or (p_changes ? 'nid_father_name' and length(btrim(p_changes->>'nid_father_name')) > 150)
     or (p_changes ? 'nid_mother_name' and length(btrim(p_changes->>'nid_mother_name')) > 150)
     or (p_changes ? 'nid_district' and length(btrim(p_changes->>'nid_district')) > 100)
     or (p_changes ? 'nid_full_address' and length(btrim(p_changes->>'nid_full_address')) > 1000) then
    raise exception 'One or more fields exceed the allowed length';
  end if;

  if p_changes ? 'nid_date_of_birth' then
    if (p_changes->>'nid_date_of_birth') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Date of birth must use YYYY-MM-DD';
    end if;
    perform (p_changes->>'nid_date_of_birth')::date;
  end if;

  select pv.user_id, pv.status
    into v_user_id, v_status
  from public.profile_verifications as pv
  where pv.id = p_verification_id
  for update;

  if not found then
    raise exception 'Verification record not found';
  end if;

  select array_agg(field order by field)
    into v_changed_fields
  from jsonb_object_keys(p_changes) as fields(field);

  update public.profile_verifications
  set
    nid_full_name = case when p_changes ? 'nid_full_name' then btrim(p_changes->>'nid_full_name') else nid_full_name end,
    nid_father_name = case when p_changes ? 'nid_father_name' then btrim(p_changes->>'nid_father_name') else nid_father_name end,
    nid_mother_name = case when p_changes ? 'nid_mother_name' then btrim(p_changes->>'nid_mother_name') else nid_mother_name end,
    nid_date_of_birth = case when p_changes ? 'nid_date_of_birth' then (p_changes->>'nid_date_of_birth')::date else nid_date_of_birth end,
    nid_district = case when p_changes ? 'nid_district' then btrim(p_changes->>'nid_district') else nid_district end,
    nid_full_address = case when p_changes ? 'nid_full_address' then btrim(p_changes->>'nid_full_address') else nid_full_address end
  where id = p_verification_id;

  if v_status = 'approved' then
    update public.nid_approved_details
    set
      nid_full_name = case when p_changes ? 'nid_full_name' then btrim(p_changes->>'nid_full_name') else nid_full_name end,
      nid_father_name = case when p_changes ? 'nid_father_name' then btrim(p_changes->>'nid_father_name') else nid_father_name end,
      nid_mother_name = case when p_changes ? 'nid_mother_name' then btrim(p_changes->>'nid_mother_name') else nid_mother_name end,
      nid_date_of_birth = case when p_changes ? 'nid_date_of_birth' then (p_changes->>'nid_date_of_birth')::date else nid_date_of_birth end,
      nid_district = case when p_changes ? 'nid_district' then btrim(p_changes->>'nid_district') else nid_district end,
      nid_full_address = case when p_changes ? 'nid_full_address' then btrim(p_changes->>'nid_full_address') else nid_full_address end
    where verification_id = p_verification_id
      and user_id = v_user_id;

    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'Approved NID record is missing; edit was cancelled';
    end if;
  end if;

  insert into public.admin_audit_log (
    actor_user_id,
    target_user_id,
    action,
    entity_type,
    entity_id,
    details
  ) values (
    p_actor_id,
    v_user_id,
    'profile_verification.nid_details.update',
    'profile_verification',
    p_verification_id::text,
    jsonb_build_object(
      'verification_id', p_verification_id,
      'status', v_status,
      'changed_fields', to_jsonb(v_changed_fields),
      'reason', btrim(p_reason)
    )
  );

  return jsonb_build_object(
    'verification_id', p_verification_id,
    'user_id', v_user_id,
    'status', v_status,
    'changed_fields', to_jsonb(v_changed_fields)
  );
end;
$function$;

revoke all on function public.admin_update_profile_verification(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.admin_update_profile_verification(uuid, uuid, jsonb, text) to service_role;

commit;

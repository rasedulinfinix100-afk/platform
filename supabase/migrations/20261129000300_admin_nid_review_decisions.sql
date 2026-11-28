-- Lotto BD — Admin NID verification approve/reject workflow
-- Purpose: atomically review pending NID submissions, preserve the previous
-- approved record until a replacement is approved, and write an audit entry.
-- Access: service_role only; the Edge Function validates the current Auth
-- user and trusted app_metadata.role before invoking this RPC.
-- No table grants, RLS policies, or customer-facing access are changed.

begin;

create or replace function public.admin_review_profile_verification(
  p_verification_id uuid,
  p_actor_id uuid,
  p_decision text,
  p_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_status text;
  v_document_path text;
  v_nid_full_name text;
  v_nid_father_name text;
  v_nid_mother_name text;
  v_nid_date_of_birth date;
  v_nid_district text;
  v_nid_full_address text;
  v_reason text;
begin
  if p_verification_id is null or p_actor_id is null then
    raise exception 'Verification and actor IDs are required';
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if p_decision = 'rejected' and (v_reason is null or length(v_reason) < 5 or length(v_reason) > 1000) then
    raise exception 'A rejection reason between 5 and 1000 characters is required';
  end if;
  if p_decision = 'approved' and v_reason is not null and length(v_reason) > 1000 then
    raise exception 'Review note cannot exceed 1000 characters';
  end if;

  select
    pv.user_id,
    pv.status,
    pv.document_path,
    pv.nid_full_name,
    pv.nid_father_name,
    pv.nid_mother_name,
    pv.nid_date_of_birth,
    pv.nid_district,
    pv.nid_full_address
  into
    v_user_id,
    v_status,
    v_document_path,
    v_nid_full_name,
    v_nid_father_name,
    v_nid_mother_name,
    v_nid_date_of_birth,
    v_nid_district,
    v_nid_full_address
  from public.profile_verifications as pv
  where pv.id = p_verification_id
  for update;

  if not found then
    raise exception 'Verification record not found';
  end if;

  if v_status <> 'pending' then
    raise exception 'Only pending verification records can be reviewed';
  end if;

  if p_decision = 'approved' then
    if nullif(btrim(v_document_path), '') is null
       or nullif(btrim(v_nid_full_name), '') is null
       or nullif(btrim(v_nid_father_name), '') is null
       or nullif(btrim(v_nid_mother_name), '') is null
       or v_nid_date_of_birth is null
       or nullif(btrim(v_nid_district), '') is null
       or nullif(btrim(v_nid_full_address), '') is null then
      raise exception 'Complete NID details and document are required before approval';
    end if;

    update public.profile_verifications
    set status = 'approved',
        reviewed_at = pg_catalog.now(),
        reviewed_by = p_actor_id,
        rejection_reason = null
    where id = p_verification_id;

    insert into public.nid_approved_details (
      user_id,
      verification_id,
      nid_full_name,
      nid_father_name,
      nid_mother_name,
      nid_date_of_birth,
      nid_district,
      nid_full_address,
      document_path,
      verified_at,
      verified_by
    ) values (
      v_user_id,
      p_verification_id,
      v_nid_full_name,
      v_nid_father_name,
      v_nid_mother_name,
      v_nid_date_of_birth,
      v_nid_district,
      v_nid_full_address,
      v_document_path,
      pg_catalog.now(),
      p_actor_id
    )
    on conflict (user_id) do update set
      verification_id = excluded.verification_id,
      nid_full_name = excluded.nid_full_name,
      nid_father_name = excluded.nid_father_name,
      nid_mother_name = excluded.nid_mother_name,
      nid_date_of_birth = excluded.nid_date_of_birth,
      nid_district = excluded.nid_district,
      nid_full_address = excluded.nid_full_address,
      document_path = excluded.document_path,
      verified_at = excluded.verified_at,
      verified_by = excluded.verified_by;
  else
    update public.profile_verifications
    set status = 'rejected',
        reviewed_at = pg_catalog.now(),
        reviewed_by = p_actor_id,
        rejection_reason = v_reason
    where id = p_verification_id;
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
    case when p_decision = 'approved'
      then 'profile_verification.nid.approve'
      else 'profile_verification.nid.reject'
    end,
    'profile_verification',
    p_verification_id::text,
    jsonb_build_object(
      'verification_id', p_verification_id,
      'decision', p_decision,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'verification_id', p_verification_id,
    'user_id', v_user_id,
    'status', p_decision
  );
end;
$function$;

revoke all on function public.admin_review_profile_verification(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_review_profile_verification(uuid, uuid, text, text) to service_role;

commit;

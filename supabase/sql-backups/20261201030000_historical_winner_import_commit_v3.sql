begin;

create function public.historical_winner_import_commit_v3(
  p_batch_id uuid,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_batch public.historical_winner_import_batches%rowtype;
  v_row public.historical_winner_import_rows%rowtype;
  v_profile_id uuid;
  v_customer_id text;
  v_historical_id uuid;
  v_ticket_id uuid;
  v_ticket_code text;
  v_numbers smallint[];
  v_count integer := 0;
  v_role text;
begin
  if p_batch_id is null or p_actor_user_id is null then
    raise exception 'batch_and_actor_required' using errcode = '22023';
  end if;

  select u.raw_app_meta_data ->> 'role'
    into v_role
    from auth.users u
   where u.id = p_actor_user_id;

  if v_role is distinct from 'admin' then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  select *
    into v_batch
    from public.historical_winner_import_batches
   where id = p_batch_id
   for update;

  if not found then
    raise exception 'historical_batch_not_found' using errcode = 'P0002';
  end if;

  if v_batch.status <> 'validated' then
    raise exception 'batch_must_be_validated' using errcode = '22023';
  end if;

  if v_batch.row_count < 1 then
    raise exception 'empty_batch' using errcode = '22023';
  end if;

  if (select count(*) from public.historical_winner_import_rows r
       where r.batch_id = p_batch_id and r.status = 'valid') <> v_batch.row_count
     or (select count(*) from public.historical_winner_import_rows r
          where r.batch_id = p_batch_id) <> v_batch.row_count then
    raise exception 'all_rows_must_be_valid' using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.historical_winner_import_rows r
     where r.batch_id = p_batch_id
     group by r.mobile
    having count(*) > 1
  ) then
    raise exception 'duplicate_mobile_inside_batch' using errcode = '23505';
  end if;

  if exists (
    select 1
      from public.historical_winner_import_rows r
      join public.profiles p on p.mobile = r.mobile
     where r.batch_id = p_batch_id
  ) then
    raise exception 'profile_mobile_already_exists_review_required' using errcode = '23505';
  end if;

  if exists (
    select 1
      from public.historical_winner_import_rows r
      join public.historical_winners h
        on h.mobile = r.mobile
       and h.draw_name = r.draw_name
       and h.winner_at = r.winner_at
       and h.winner_rank = r.winner_rank
     where r.batch_id = p_batch_id
  ) then
    raise exception 'historical_winner_already_imported' using errcode = '23505';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(784212, 1);

  for v_row in
    select *
      from public.historical_winner_import_rows
     where batch_id = p_batch_id
     order by row_number
     for update
  loop
    if v_row.winner_name is null
       or v_row.mobile is null
       or v_row.draw_name is null
       or v_row.winner_rank is null
       or v_row.ticket_price_bdt_atomic is null
       or v_row.prize_amount_bdt_atomic is null
       or v_row.winner_at is null then
      raise exception 'row_%_missing_required_data', v_row.row_number using errcode = '22023';
    end if;

    insert into public.profiles (
      id, auth_user_id, profile_source, full_name, mobile, email,
      account_status, created_at
    )
    values (
      pg_catalog.gen_random_uuid(), null, 'manual', pg_catalog.btrim(v_row.winner_name),
      v_row.mobile, null, 'active', pg_catalog.now()
    )
    returning id, customer_id into v_profile_id, v_customer_id;

    insert into public.admin_audit_log (
      actor_user_id, target_user_id, action, entity_type, entity_id, details
    )
    values (
      p_actor_user_id, null, 'profile.manual.create', 'profile',
      v_profile_id::text,
      pg_catalog.jsonb_build_object(
        'customer_id', v_customer_id,
        'profile_source', 'manual',
        'created_by', 'historical_winner_import_commit_v3',
        'batch_id', p_batch_id,
        'import_row_id', v_row.id
      )
    );

    insert into public.historical_winners (
      batch_id, import_row_id, profile_id, winner_name, mobile, draw_name,
      winner_rank, ticket_price_bdt_atomic, prize_amount_bdt_atomic,
      winner_at, source_timezone, created_by
    ) values (
      p_batch_id, v_row.id, v_profile_id, v_row.winner_name, v_row.mobile,
      v_row.draw_name, v_row.winner_rank, v_row.ticket_price_bdt_atomic,
      v_row.prize_amount_bdt_atomic, v_row.winner_at, 'Asia/Dhaka', p_actor_user_id
    ) returning id into v_historical_id;

    select pg_catalog.array_agg(chosen.candidate::smallint)
      into v_numbers
      from (
        select gs as candidate
          from pg_catalog.generate_series(1, 72) gs
         order by pg_catalog.random()
         limit 11
      ) chosen;

    if v_numbers is null or pg_catalog.cardinality(v_numbers) <> 11 then
      raise exception 'historical_ticket_number_generation_failed';
    end if;

    insert into public.historical_winner_tickets (
      historical_winner_id, ticket_numbers, created_by
    ) values (
      v_historical_id, v_numbers, p_actor_user_id
    ) returning id, ticket_code into v_ticket_id, v_ticket_code;

    insert into public.admin_audit_log (
      actor_user_id, target_user_id, action, entity_type, entity_id, details
    ) values (
      p_actor_user_id, null, 'historical.ticket.reference.generate',
      'historical_winner_ticket', v_ticket_id::text,
      pg_catalog.jsonb_build_object(
        'historical_winner_id', v_historical_id,
        'ticket_code', v_ticket_code,
        'ticket_numbers', pg_catalog.to_jsonb(v_numbers),
        'reference_source', 'system_generated_archive_reference',
        'original_ticket_data_recovered', false,
        'generated_during_import', true,
        'batch_id', p_batch_id,
        'import_row_id', v_row.id
      )
    );

    update public.historical_winner_import_rows
       set status = 'imported',
           historical_winner_id = v_historical_id,
           error_message = null
     where id = v_row.id;

    v_count := v_count + 1;
  end loop;

  update public.historical_winner_import_batches
     set status = 'imported',
         imported_count = v_count,
         completed_at = pg_catalog.now()
   where id = p_batch_id;

  return pg_catalog.jsonb_build_object(
    'batch_id', p_batch_id,
    'imported_count', v_count,
    'tickets_generated_count', v_count,
    'ticket_reference_source', 'system_generated_archive_reference',
    'status', 'imported'
  );
end;
$function$;

revoke all on function public.historical_winner_import_commit_v3(uuid, uuid) from public;
revoke all on function public.historical_winner_import_commit_v3(uuid, uuid) from anon, authenticated;
grant execute on function public.historical_winner_import_commit_v3(uuid, uuid) to service_role;

commit;

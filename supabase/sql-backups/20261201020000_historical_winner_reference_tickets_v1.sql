-- Historical winner reference tickets v1.
-- These are explicitly generated archive references, not recovered original ticket data.
-- Kept separate from live ticket_issues, ticket_draws and ticket_registry.

create table public.historical_winner_tickets (
  id uuid primary key default gen_random_uuid(),
  historical_winner_id uuid not null unique
    references public.historical_winners(id) on delete restrict,
  ticket_code text not null unique
    default ('LTH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))),
  ticket_numbers smallint[] not null,
  reference_source text not null default 'system_generated_archive_reference'
    check (reference_source = 'system_generated_archive_reference'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint historical_winner_ticket_numbers_count
    check (cardinality(ticket_numbers) = 11),
  constraint historical_winner_ticket_numbers_valid
    check (
      array_position(ticket_numbers, null) is null
      and 1 <= all(ticket_numbers)
      and 72 >= all(ticket_numbers)
      and (select count(distinct n) from unnest(ticket_numbers) n) = 11
    )
);

create index historical_winner_tickets_created_at_idx
  on public.historical_winner_tickets(created_at desc);

alter table public.historical_winner_tickets enable row level security;
revoke all on public.historical_winner_tickets from public, anon, authenticated;
grant select, insert, update, delete on public.historical_winner_tickets to service_role;

create function public.historical_winner_ticket_generate_v1(p_actor_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text;
  v_winner record;
  v_numbers smallint[];
  v_ticket_id uuid;
  v_ticket_code text;
  v_created integer := 0;
begin
  if p_actor_user_id is null then
    raise exception 'actor_required' using errcode = '22023';
  end if;

  select u.raw_app_meta_data ->> 'role'
    into v_role
    from auth.users u
   where u.id = p_actor_user_id;

  if v_role is distinct from 'admin' then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(784212, 1);

  for v_winner in
    select h.id, h.winner_name, h.draw_name, h.winner_rank,
           h.ticket_price_bdt_atomic, h.prize_amount_bdt_atomic
      from public.historical_winners h
     where not exists (
       select 1 from public.historical_winner_tickets t
        where t.historical_winner_id = h.id
     )
     order by h.winner_at, h.id
     for update
  loop
    select pg_catalog.array_agg(candidate::smallint)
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

    insert into public.historical_winner_tickets(
      historical_winner_id, ticket_numbers, created_by
    ) values (
      v_winner.id, v_numbers, p_actor_user_id
    )
    returning id, ticket_code into v_ticket_id, v_ticket_code;

    insert into public.admin_audit_log(
      actor_user_id, target_user_id, action, entity_type, entity_id, details
    ) values (
      p_actor_user_id, null, 'historical.ticket.reference.generate',
      'historical_winner_ticket', v_ticket_id::text,
      pg_catalog.jsonb_build_object(
        'historical_winner_id', v_winner.id,
        'ticket_code', v_ticket_code,
        'ticket_numbers', pg_catalog.to_jsonb(v_numbers),
        'reference_source', 'system_generated_archive_reference',
        'original_ticket_data_recovered', false
      )
    );

    v_created := v_created + 1;
  end loop;

  return pg_catalog.jsonb_build_object(
    'created_count', v_created,
    'status', 'completed',
    'reference_source', 'system_generated_archive_reference'
  );
end;
$function$;

revoke all on function public.historical_winner_ticket_generate_v1(uuid)
  from public, anon, authenticated;
grant execute on function public.historical_winner_ticket_generate_v1(uuid)
  to service_role;

create function public.historical_ticket_verify_public_v1(p_ticket_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if p_ticket_code is null
     or p_ticket_code !~ '^LTH-[A-F0-9]{16}$' then
    return pg_catalog.jsonb_build_object(
      'verified', false, 'reason', 'invalid_ticket_reference'
    );
  end if;

  select pg_catalog.jsonb_build_object(
    'verified', true,
    'ticket_code', t.ticket_code,
    'ticket_numbers', pg_catalog.to_jsonb(t.ticket_numbers),
    'reference_source', t.reference_source,
    'original_ticket_data_recovered', false,
    'winner_name', h.winner_name,
    'draw_name', h.draw_name,
    'winner_rank', h.winner_rank,
    'ticket_price_bdt_atomic', h.ticket_price_bdt_atomic,
    'prize_amount_bdt_atomic', h.prize_amount_bdt_atomic,
    'winner_at', h.winner_at,
    'historical', true
  )
  into v_result
  from public.historical_winner_tickets t
  join public.historical_winners h on h.id = t.historical_winner_id
  where pg_catalog.upper(t.ticket_code) = pg_catalog.upper(p_ticket_code);

  return pg_catalog.coalesce(
    v_result,
    pg_catalog.jsonb_build_object('verified', false, 'reason', 'ticket_not_found')
  );
end;
$function$;

revoke all on function public.historical_ticket_verify_public_v1(text) from public;
grant execute on function public.historical_ticket_verify_public_v1(text)
  to anon, authenticated, service_role;

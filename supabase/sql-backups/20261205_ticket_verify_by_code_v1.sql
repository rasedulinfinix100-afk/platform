-- Ticket ID-only verification v1.
-- Adds a new public lookup RPC. Existing verification RPCs and ticket logic remain untouched.
-- Returns only ticket/draw/prize verification fields; no user profile or contact data.

create function public.ticket_verify_by_code_v1(p_ticket_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_code text;
  v_result jsonb;
begin
  v_code := pg_catalog.upper(pg_catalog.btrim(p_ticket_code));

  if v_code is null
     or v_code !~ '^(LT|LTH)-[A-F0-9]{16}$' then
    return pg_catalog.jsonb_build_object(
      'verified', false,
      'reason', 'invalid_ticket_reference'
    );
  end if;

  if pg_catalog.left(v_code, 4) = 'LTH-' then
    select pg_catalog.jsonb_build_object(
      'verified', true,
      'ticket_code', t.ticket_code,
      'ticket_numbers', pg_catalog.to_jsonb(t.ticket_numbers),
      'reference_source', t.reference_source,
      'original_ticket_data_recovered', false,
      'historical', true,
      'winner', true,
      'winner_rank', h.winner_rank,
      'ticket_price_bdt_atomic', h.ticket_price_bdt_atomic,
      'prize_amount_bdt_atomic', h.prize_amount_bdt_atomic,
      'draw_name', h.draw_name,
      'draw_at', h.winner_at,
      'draw_status', 'historical',
      'result_at', h.winner_at,
      'ticket_source', 'historical'
    )
    into v_result
    from public.historical_winner_tickets t
    join public.historical_winners h
      on h.id = t.historical_winner_id
    where pg_catalog.upper(t.ticket_code) = v_code;

    return pg_catalog.coalesce(
      v_result,
      pg_catalog.jsonb_build_object('verified', false, 'reason', 'ticket_not_found')
    );
  end if;

  select pg_catalog.jsonb_build_object(
    'verified', true,
    'ticket_code', ti.ticket_code,
    'ticket_numbers', pg_catalog.to_jsonb(ti.ticket_numbers),
    'ticket_price_bdt_atomic', ti.ticket_price_bdt_atomic,
    'ticket_source', ti.ticket_source,
    'historical', false,
    'draw_id', d.id,
    'draw_name', d.draw_name,
    'draw_at', d.draw_at,
    'draw_status', d.status,
    'winner', (w.id is not null),
    'winner_rank', w.winner_rank,
    'prize_amount_bdt_atomic', w.prize_amount_bdt_atomic,
    'result_at', w.result_at
  )
  into v_result
  from public.ticket_issues ti
  join public.ticket_draws d
    on d.id = ti.draw_id
  left join lateral (
    select tw.id, tw.winner_rank, tw.prize_amount_bdt_atomic, tw.result_at
    from public.ticket_winners tw
    where tw.ticket_issue_id = ti.id
    order by tw.result_at desc nulls last, tw.created_at desc
    limit 1
  ) w on true
  where pg_catalog.upper(ti.ticket_code) = v_code;

  return pg_catalog.coalesce(
    v_result,
    pg_catalog.jsonb_build_object('verified', false, 'reason', 'ticket_not_found')
  );
end;
$function$;

revoke all on function public.ticket_verify_by_code_v1(text)
  from public, anon, authenticated;
grant execute on function public.ticket_verify_by_code_v1(text)
  to anon, authenticated, service_role;

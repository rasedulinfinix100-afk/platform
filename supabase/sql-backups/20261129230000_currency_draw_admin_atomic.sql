-- Atomic admin draw lifecycle operations for Global Currency / Ticket system.
-- Additive migration only. Existing financial SQL functions are not modified.
begin;

create or replace function public.currency_admin_create_draw(
  p_actor_user_id uuid,
  p_draw_name text,
  p_draw_at timestamptz
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_draw public.ticket_draws%rowtype;
begin
  if p_actor_user_id is null then raise exception 'invalid_actor'; end if;
  if p_draw_name is null or length(btrim(p_draw_name)) not between 3 and 100 then
    raise exception 'invalid_draw_name';
  end if;
  if p_draw_at is null or p_draw_at <= now() then raise exception 'invalid_draw_time'; end if;

  insert into public.ticket_draws(
    draw_name, draw_at, status, number_min, number_max, numbers_per_purchase, created_by
  ) values (
    btrim(p_draw_name), p_draw_at, 'scheduled', 1, 72, 11, p_actor_user_id
  ) returning * into v_draw;

  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(
    p_actor_user_id,'ticket.draw.created','ticket_draw',v_draw.id::text,
    jsonb_build_object('draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at)
  );

  return jsonb_build_object(
    'id',v_draw.id,'draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at,
    'status',v_draw.status,'number_min',v_draw.number_min,'number_max',v_draw.number_max,
    'numbers_per_purchase',v_draw.numbers_per_purchase
  );
end;
$$;

create or replace function public.currency_admin_set_draw_status(
  p_actor_user_id uuid,
  p_draw_id uuid,
  p_status text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_previous public.ticket_draws%rowtype; v_draw public.ticket_draws%rowtype;
begin
  if p_actor_user_id is null or p_draw_id is null then raise exception 'invalid_draw_request'; end if;
  if p_status not in ('open','closed','cancelled') then raise exception 'invalid_draw_status'; end if;

  select * into v_previous from public.ticket_draws where id=p_draw_id for update;
  if not found then raise exception 'draw_not_found'; end if;
  if p_status='open' and v_previous.draw_at <= now() then raise exception 'draw_time_passed'; end if;
  if v_previous.status='drawn' then raise exception 'draw_already_finalized'; end if;

  update public.ticket_draws
    set status=p_status, updated_at=now()
    where id=p_draw_id
    returning * into v_draw;

  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(
    p_actor_user_id,'ticket.draw.status_updated','ticket_draw',p_draw_id::text,
    jsonb_build_object('from',v_previous.status,'to',v_draw.status)
  );

  return jsonb_build_object(
    'id',v_draw.id,'draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at,'status',v_draw.status
  );
end;
$$;

revoke all on function public.currency_admin_create_draw(uuid,text,timestamptz) from public, anon, authenticated;
revoke all on function public.currency_admin_set_draw_status(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.currency_admin_create_draw(uuid,text,timestamptz) to service_role;
grant execute on function public.currency_admin_set_draw_status(uuid,uuid,text) to service_role;

commit;

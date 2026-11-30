-- Allow safe editing of a legacy Open draw only while it has no purchases or winners.
-- New versioned RPC; the earlier v2 function and all legacy functions remain untouched.
begin;

create function public.currency_admin_update_draw_v3(
  p_actor_user_id uuid,p_draw_id uuid,p_draw_name text,p_draw_at timestamptz,p_prizes jsonb
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_draw public.ticket_draws%rowtype;
  v_item jsonb;
  v_count integer:=0;
  v_price bigint;
  v_pool bigint;
  v_first bigint;
  v_second bigint;
  v_third bigint;
begin
  if p_actor_user_id is null or not exists(select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin') then
    raise exception 'admin_required' using errcode='42501';
  end if;
  if p_draw_id is null then raise exception 'invalid_draw_id'; end if;
  if p_draw_name is null or length(btrim(p_draw_name)) not between 3 and 100 then raise exception 'invalid_draw_name'; end if;
  if p_draw_at is null or p_draw_at<=now() then raise exception 'invalid_draw_time'; end if;
  if jsonb_typeof(p_prizes)<>'array' or jsonb_array_length(p_prizes)<1 or jsonb_array_length(p_prizes)>7 then
    raise exception 'draw_prize_configuration_required';
  end if;

  select * into v_draw from public.ticket_draws where id=p_draw_id for update;
  if not found then raise exception 'draw_not_found'; end if;
  if v_draw.status not in ('scheduled','hold','open') then raise exception 'draw_edit_locked_after_sales_closed'; end if;
  if exists(select 1 from public.ticket_purchases p where p.draw_id=p_draw_id)
     or exists(select 1 from public.ticket_winners w where w.draw_id=p_draw_id) then
    raise exception 'draw_edit_locked_after_purchase_or_winner';
  end if;

  update public.ticket_draws set draw_name=btrim(p_draw_name),draw_at=p_draw_at,updated_at=now()
  where id=p_draw_id returning * into v_draw;
  delete from public.ticket_draw_prizes where draw_id=p_draw_id;

  for v_item in select value from jsonb_array_elements(p_prizes)
  loop
    v_price:=(v_item->>'ticket_price_bdt_atomic')::bigint;
    v_pool:=(v_item->>'prize_pool_bdt_atomic')::bigint;
    v_first:=(v_item->>'first_prize_bdt_atomic')::bigint;
    v_second:=(v_item->>'second_prize_bdt_atomic')::bigint;
    v_third:=(v_item->>'third_prize_bdt_atomic')::bigint;
    if not exists(select 1 from public.ticket_price_tiers t where t.price_bdt_atomic=v_price and t.enabled=true) then raise exception 'ticket_price_unavailable'; end if;
    if v_pool<=0 or v_first<=0 or v_second<=0 or v_third<=0
       or v_first::numeric+v_second::numeric+v_third::numeric>v_pool::numeric then raise exception 'invalid_prize_distribution'; end if;
    insert into public.ticket_draw_prizes(draw_id,ticket_price_bdt_atomic,prize_pool_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic)
    values(p_draw_id,v_price,v_pool,v_first,v_second,v_third);
    v_count:=v_count+1;
  end loop;

  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'ticket.draw.updated.v3','ticket_draw',p_draw_id::text,
    jsonb_build_object('draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at,'prize_tiers',v_count,'status',v_draw.status));
  return jsonb_build_object('id',v_draw.id,'draw_name',v_draw.draw_name,'draw_at',v_draw.draw_at,'status',v_draw.status,'prize_tiers',v_count);
end;
$$;

revoke all on function public.currency_admin_update_draw_v3(uuid,uuid,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.currency_admin_update_draw_v3(uuid,uuid,text,timestamptz,jsonb) to service_role;
commit;

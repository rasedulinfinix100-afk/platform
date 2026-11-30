-- Lifetime one-winner-per-profile rule. Ticket purchasing is not restricted.
create unique index if not exists ticket_winners_one_win_per_profile_uq
  on public.ticket_winners(profile_id) where profile_id is not null;

CREATE OR REPLACE FUNCTION public.winner_admin_pick_random_v4(p_actor_user_id uuid, p_draw_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_draw public.ticket_draws%rowtype;v_tier public.ticket_draw_prizes%rowtype;
  v_ticket public.ticket_issues%rowtype;v_rank text;v_prize bigint;
  v_count integer:=0;v_results jsonb:='[]'::jsonb;v_winner_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(784211, 1);
  if p_actor_user_id is null or not exists(select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin') then
    raise exception 'admin_required' using errcode='42501';
  end if;
  select * into v_draw from public.ticket_draws where id=p_draw_id for update;
  if not found then raise exception 'draw_not_found'; end if;
  if v_draw.status<>'closed' then raise exception 'draw_must_be_closed'; end if;
  if exists(select 1 from public.ticket_winners w where w.draw_id=p_draw_id and w.winner_type='random') then raise exception 'random_winners_already_selected'; end if;

  for v_tier in select * from public.ticket_draw_prizes where draw_id=p_draw_id order by ticket_price_bdt_atomic
  loop
    foreach v_rank in array array['first','second','third']
    loop
      if exists(select 1 from public.ticket_winners w where w.draw_id=p_draw_id and w.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic and w.winner_rank=v_rank) then
        continue;
      end if;
      select ti.* into v_ticket from public.ticket_issues ti
      where ti.draw_id=p_draw_id and ti.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic
        and ti.ticket_source='purchase'
        and not exists(select 1 from public.ticket_winners w where w.ticket_issue_id=ti.id)
        and not exists(select 1 from public.ticket_winners prior_w where prior_w.profile_id=ti.profile_id)
      order by random() limit 1 for update skip locked;
      if not found then raise exception 'not_enough_eligible_tickets_for_all_prize_ranks'; end if;
      v_prize:=case v_rank when 'first' then v_tier.first_prize_bdt_atomic when 'second' then v_tier.second_prize_bdt_atomic else v_tier.third_prize_bdt_atomic end;
      insert into public.ticket_winners(draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,winner_at,result_at,created_by,ticket_issue_id,winner_rank,prize_amount_bdt_atomic)
      values(p_draw_id,v_ticket.profile_id,'random',v_ticket.purchase_id,v_ticket.ticket_price_bdt_atomic,now(),v_draw.draw_at,p_actor_user_id,v_ticket.id,v_rank,v_prize)
      returning id into v_winner_id;
      v_count:=v_count+1;
      v_results:=v_results||jsonb_build_array(jsonb_build_object(
        'winner_id',v_winner_id,'ticket_id',v_ticket.id,'ticket_code',v_ticket.ticket_code,
        'ticket_numbers',to_jsonb(v_ticket.ticket_numbers),'ticket_price_bdt_atomic',v_ticket.ticket_price_bdt_atomic,
        'winner_rank',v_rank,'prize_amount_bdt_atomic',v_prize,'profile_id',v_ticket.profile_id
      ));
    end loop;
  end loop;
  if v_count=0 then raise exception 'no_eligible_ticket_purchases'; end if;
  update public.ticket_draws set status='drawn',updated_at=now() where id=p_draw_id;
  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'winner.random.pick.v4','ticket_draw',p_draw_id::text,jsonb_build_object('winner_count',v_count,'winners',v_results));
  return jsonb_build_object('draw_id',p_draw_id,'winner_count',v_count,'winners',v_results);
end;
$function$;

CREATE OR REPLACE FUNCTION public.winner_admin_create_manual_v5(p_actor_user_id uuid, p_full_name text, p_mobile text, p_email text, p_ticket_price_bdt_atomic bigint, p_profile_created_at timestamp with time zone, p_winner_at timestamp with time zone, p_result_at timestamp with time zone, p_draw_id uuid, p_ticket_numbers smallint[], p_winner_rank text, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_profile_id uuid;v_winner_id uuid;v_customer_id text;
  v_ticket public.ticket_issues%rowtype;v_prize bigint;
  v_mobile text:=nullif(btrim(coalesce(p_mobile,'')),'');
  v_email text:=nullif(lower(btrim(coalesce(p_email,''))),'');
begin
  perform pg_catalog.pg_advisory_xact_lock(784211, 1);
  if p_actor_user_id is null or not exists(select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin') then
    raise exception 'admin_required' using errcode='42501';
  end if;
  if p_full_name is null or length(btrim(p_full_name)) not between 2 and 120 then raise exception 'invalid_full_name'; end if;
  if v_mobile is not null and v_mobile !~ '^\+8801[3-9][0-9]{8}$' then raise exception 'invalid_mobile'; end if;
  if v_email is not null and (length(v_email)>254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then raise exception 'invalid_email'; end if;
  if p_ticket_price_bdt_atomic is null or p_ticket_price_bdt_atomic<=0 then raise exception 'invalid_ticket_price'; end if;
  if p_profile_created_at is null or p_winner_at is null or p_result_at is null then raise exception 'profile_winner_and_result_dates_required'; end if;
  if p_draw_id is null then raise exception 'draw_required_for_manual_winner'; end if;
  if p_ticket_numbers is null or cardinality(p_ticket_numbers)<>11
    or (select count(distinct n) from unnest(p_ticket_numbers) n)<>11
    or exists(select 1 from unnest(p_ticket_numbers) n where n<1 or n>72) then
    raise exception 'exactly_11_unique_ticket_numbers_required';
  end if;
  if p_winner_rank not in ('first','second','third') then raise exception 'invalid_winner_rank'; end if;
  if not exists(select 1 from public.ticket_draws d where d.id=p_draw_id) then raise exception 'draw_not_found'; end if;
  if v_mobile is null and v_email is null then raise exception 'winner_contact_required_for_once_only_rule'; end if;
  if exists(select 1 from public.ticket_winners w join public.profiles wp on wp.id=w.profile_id where (v_mobile is not null and wp.mobile=v_mobile) or (v_email is not null and lower(wp.email)=v_email)) then raise exception 'user_already_won'; end if;
  select case p_winner_rank when 'first' then first_prize_bdt_atomic when 'second' then second_prize_bdt_atomic else third_prize_bdt_atomic end
    into v_prize from public.ticket_draw_prizes where draw_id=p_draw_id and ticket_price_bdt_atomic=p_ticket_price_bdt_atomic;
  if v_prize is null or v_prize<=0 then raise exception 'draw_prize_tier_not_configured'; end if;
  if exists(select 1 from public.ticket_purchase_numbers n where n.draw_id=p_draw_id and n.number=any(p_ticket_numbers)) then
    raise exception 'manual_ticket_numbers_already_sold';
  end if;
  if exists(select 1 from public.ticket_issues t where t.draw_id=p_draw_id and t.ticket_numbers && p_ticket_numbers) then
    raise exception 'manual_ticket_numbers_already_issued';
  end if;
  if v_mobile is not null and exists(select 1 from public.profiles p where p.mobile=v_mobile) then raise exception 'duplicate_profile_mobile'; end if;
  if v_email is not null and exists(select 1 from public.profiles p where lower(p.email)=v_email) then raise exception 'duplicate_profile_email'; end if;

  insert into public.profiles(id,auth_user_id,profile_source,full_name,mobile,email,account_status,created_at)
  values(gen_random_uuid(),null,'manual',btrim(p_full_name),v_mobile,v_email,'active',p_profile_created_at)
  returning id,customer_id into v_profile_id,v_customer_id;

  insert into public.ticket_issues(draw_id,profile_id,ticket_numbers,ticket_price_bdt_atomic,ticket_source,created_by)
  values(p_draw_id,v_profile_id,p_ticket_numbers,p_ticket_price_bdt_atomic,'manual',p_actor_user_id)
  returning * into v_ticket;

  insert into public.ticket_winners(
    draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,winner_at,result_at,
    notes,created_by,ticket_issue_id,winner_rank,prize_amount_bdt_atomic
  ) values(
    p_draw_id,v_profile_id,'manual',null,p_ticket_price_bdt_atomic,p_winner_at,p_result_at,
    nullif(left(btrim(coalesce(p_notes,'')),1000),''),p_actor_user_id,v_ticket.id,p_winner_rank,v_prize
  ) returning id into v_winner_id;

  insert into public.admin_audit_log(actor_user_id,target_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,null,'winner.manual.create.v5','ticket_winner',v_winner_id::text,
    jsonb_build_object('profile_id',v_profile_id,'customer_id',v_customer_id,'ticket_id',v_ticket.id,
      'ticket_code',v_ticket.ticket_code,'ticket_numbers',to_jsonb(v_ticket.ticket_numbers),
      'ticket_price_bdt_atomic',p_ticket_price_bdt_atomic,'winner_rank',p_winner_rank,
      'prize_amount_bdt_atomic',v_prize,'draw_id',p_draw_id,
      'profile_created_at',p_profile_created_at,'winner_at',p_winner_at,'result_at',p_result_at));
  return jsonb_build_object('winner_id',v_winner_id,'profile_id',v_profile_id,'customer_id',v_customer_id,
    'ticket_id',v_ticket.id,'ticket_code',v_ticket.ticket_code,'ticket_numbers',to_jsonb(v_ticket.ticket_numbers),
    'winner_rank',p_winner_rank,'prize_amount_bdt_atomic',v_prize);
end;
$function$;

revoke all on function public.winner_admin_pick_random_v4(uuid,uuid) from public, anon, authenticated;
grant execute on function public.winner_admin_pick_random_v4(uuid,uuid) to service_role;
revoke all on function public.winner_admin_create_manual_v5(uuid,text,text,text,bigint,timestamptz,timestamptz,timestamptz,uuid,smallint[],text,text) from public, anon, authenticated;
grant execute on function public.winner_admin_create_manual_v5(uuid,text,text,text,bigint,timestamptz,timestamptz,timestamptz,uuid,smallint[],text,text) to service_role;

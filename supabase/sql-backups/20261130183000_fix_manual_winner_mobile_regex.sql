-- Fix Bangladesh mobile validation in the additive Manual Winner v6 RPC.
-- Use [+] so PostgreSQL's regex engine matches a literal plus without SQL backslash escaping.
CREATE OR REPLACE FUNCTION public.winner_admin_create_manual_v6(
  p_actor_user_id uuid,
  p_full_name text,
  p_mobile text,
  p_email text,
  p_profile_created_at timestamp with time zone,
  p_winner_at timestamp with time zone,
  p_result_at timestamp with time zone,
  p_draw_id uuid,
  p_winner_rank text,
  p_notes text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_profile_id uuid;
  v_winner_id uuid;
  v_customer_id text;
  v_ticket public.ticket_issues%rowtype;
  v_draw public.ticket_draws%rowtype;
  v_ticket_price bigint;
  v_prize bigint;
  v_numbers smallint[];
  v_mobile text:=nullif(btrim(coalesce(p_mobile,'')),'');
  v_email text:=nullif(lower(btrim(coalesce(p_email,''))),'');
begin
  perform pg_catalog.pg_advisory_xact_lock(784211,1);

  if p_actor_user_id is null or not exists(
    select 1 from auth.users u
    where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then
    raise exception 'admin_required' using errcode='42501';
  end if;
  if p_full_name is null or length(btrim(p_full_name)) not between 2 and 120 then
    raise exception 'invalid_full_name';
  end if;
  if v_mobile is not null and v_mobile !~ '^[+]8801[3-9][0-9]{8}$' then
    raise exception 'invalid_mobile';
  end if;
  if v_email is not null and (length(v_email)>254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then
    raise exception 'invalid_email';
  end if;
  if v_mobile is null and v_email is null then
    raise exception 'winner_contact_required_for_once_only_rule';
  end if;
  if p_profile_created_at is null or p_winner_at is null or p_result_at is null then
    raise exception 'profile_winner_and_result_dates_required';
  end if;
  if p_draw_id is null then raise exception 'draw_required_for_manual_winner'; end if;
  if p_winner_rank not in ('first','second','third') then raise exception 'invalid_winner_rank'; end if;

  select * into v_draw from public.ticket_draws d where d.id=p_draw_id for update;
  if not found then raise exception 'draw_not_found'; end if;
  if v_draw.numbers_per_purchase<>11 then
    raise exception 'manual_winner_requires_11_number_ticket';
  end if;

  if exists(
    select 1 from public.ticket_winners w
    join public.profiles wp on wp.id=w.profile_id
    where (v_mobile is not null and wp.mobile=v_mobile)
       or (v_email is not null and lower(wp.email)=v_email)
  ) then
    raise exception 'user_already_won';
  end if;

  select tier.ticket_price_bdt_atomic,
    case p_winner_rank
      when 'first' then tier.first_prize_bdt_atomic
      when 'second' then tier.second_prize_bdt_atomic
      else tier.third_prize_bdt_atomic
    end
  into v_ticket_price,v_prize
  from public.ticket_draw_prizes tier
  where tier.draw_id=p_draw_id
  order by
    case p_winner_rank
      when 'first' then tier.first_prize_bdt_atomic
      when 'second' then tier.second_prize_bdt_atomic
      else tier.third_prize_bdt_atomic
    end desc,
    tier.ticket_price_bdt_atomic asc
  limit 1;

  if v_ticket_price is null or v_prize is null or v_prize<=0 then
    raise exception 'draw_prize_tier_not_configured';
  end if;

  select pg_catalog.array_agg(candidate::smallint order by pg_catalog.random())
  into v_numbers
  from (
    select gs as candidate
    from pg_catalog.generate_series(v_draw.number_min::integer,v_draw.number_max::integer) gs
    where not exists(
      select 1 from public.ticket_purchase_numbers pn
      where pn.draw_id=p_draw_id and pn.number=gs
    )
    and not exists(
      select 1 from public.ticket_issues ti
      where ti.draw_id=p_draw_id and ti.ticket_numbers @> array[gs::smallint]
    )
    and not exists(
      select 1 from public.ticket_registry tr
      where tr.draw_id=p_draw_id and tr.ticket_number=gs::smallint
    )
    order by pg_catalog.random()
    limit 11
  ) available;

  if v_numbers is null or pg_catalog.cardinality(v_numbers)<>11 then
    raise exception 'not_enough_available_ticket_numbers';
  end if;

  if v_mobile is not null and exists(select 1 from public.profiles p where p.mobile=v_mobile) then
    raise exception 'duplicate_profile_mobile';
  end if;
  if v_email is not null and exists(select 1 from public.profiles p where lower(p.email)=v_email) then
    raise exception 'duplicate_profile_email';
  end if;

  insert into public.profiles(
    id,auth_user_id,profile_source,full_name,mobile,email,account_status,created_at
  )
  values(pg_catalog.gen_random_uuid(),null,'manual',btrim(p_full_name),v_mobile,v_email,'active',p_profile_created_at)
  returning id,customer_id into v_profile_id,v_customer_id;

  insert into public.ticket_issues(
    draw_id,profile_id,ticket_numbers,ticket_price_bdt_atomic,ticket_source,created_by
  )
  values(p_draw_id,v_profile_id,v_numbers,v_ticket_price,'manual',p_actor_user_id)
  returning * into v_ticket;

  insert into public.ticket_winners(
    draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,winner_at,result_at,
    notes,created_by,ticket_issue_id,winner_rank,prize_amount_bdt_atomic
  )
  values(
    p_draw_id,v_profile_id,'manual',null,v_ticket_price,p_winner_at,p_result_at,
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_notes,'')),1000),''),p_actor_user_id,
    v_ticket.id,p_winner_rank,v_prize
  )
  returning id into v_winner_id;

  insert into public.admin_audit_log(
    actor_user_id,target_user_id,action,entity_type,entity_id,details
  )
  values(
    p_actor_user_id,null,'winner.manual.create.v6','ticket_winner',v_winner_id::text,
    pg_catalog.jsonb_build_object(
      'profile_id',v_profile_id,'customer_id',v_customer_id,
      'ticket_id',v_ticket.id,'ticket_code',v_ticket.ticket_code,
      'ticket_numbers',pg_catalog.to_jsonb(v_ticket.ticket_numbers),
      'ticket_price_bdt_atomic',v_ticket_price,'winner_rank',p_winner_rank,
      'prize_amount_bdt_atomic',v_prize,'draw_id',p_draw_id,
      'profile_created_at',p_profile_created_at,'winner_at',p_winner_at,'result_at',p_result_at
    )
  );

  return pg_catalog.jsonb_build_object(
    'winner_id',v_winner_id,'profile_id',v_profile_id,'customer_id',v_customer_id,
    'ticket_id',v_ticket.id,'ticket_code',v_ticket.ticket_code,
    'ticket_numbers',pg_catalog.to_jsonb(v_ticket.ticket_numbers),
    'ticket_price_bdt_atomic',v_ticket_price,'winner_rank',p_winner_rank,
    'prize_amount_bdt_atomic',v_prize
  );
end;
$function$;

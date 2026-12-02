-- Conservative eligibility precheck: distinct profiles and no cross-tier profile overlap.
create or replace function public.winner_admin_currency_precheck_v3(
  p_actor_user_id uuid,
  p_draw_id uuid,
  p_currency text
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_draw public.ticket_draws%rowtype;
  v_tier record;
  v_rows jsonb := '[]'::jsonb;
  v_used_profiles uuid[] := array[]::uuid[];
  v_profiles uuid[];
  v_missing text[];
  v_count integer;
  v_safe integer;
  v_total integer:=0;
  v_required integer:=0;
  v_ready boolean:=true;
begin
  if p_actor_user_id is null or not exists(
    select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  if p_currency not in ('BDT','USDT') then raise exception 'invalid_currency'; end if;
  select * into v_draw from public.ticket_draws where id=p_draw_id;
  if not found then raise exception 'draw_not_found'; end if;
  if v_draw.status not in ('closed','drawn') then raise exception 'draw_must_be_closed'; end if;

  for v_tier in select * from public.ticket_draw_prizes where draw_id=p_draw_id order by ticket_price_bdt_atomic
  loop
    select coalesce(array_agg(distinct ti.profile_id),array[]::uuid[])
      into v_profiles
    from public.ticket_issues ti
    join public.ticket_purchases tp on tp.id=ti.purchase_id
    where ti.draw_id=p_draw_id
      and ti.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic
      and ti.ticket_source='purchase'
      and tp.charged_currency=p_currency
      and tp.user_id is not null
      and (p_currency<>'USDT' or tp.rate_bdt_per_usdt_snapshot is not null)
      and not exists(select 1 from public.ticket_winners w where w.ticket_issue_id=ti.id)
      and not exists(select 1 from public.ticket_winners w where w.profile_id=ti.profile_id);

    v_count:=coalesce(cardinality(v_profiles),0);
    select coalesce(array_agg(r),array[]::text[]) into v_missing
    from unnest(array['first','second','third']::text[]) r
    where not exists(
      select 1 from public.ticket_winners w
      where w.draw_id=p_draw_id
        and w.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic
        and w.winner_rank=r
        and coalesce(w.prize_currency,'BDT')=p_currency
    );

    select count(*)::integer into v_safe
    from unnest(v_profiles) profile_id
    where not (profile_id=any(v_used_profiles));

    v_required:=v_required+cardinality(v_missing);
    v_total:=v_total+v_safe;
    if v_safe<cardinality(v_missing) then v_ready:=false; end if;

    v_rows:=v_rows||jsonb_build_array(jsonb_build_object(
      'ticket_price_bdt_atomic',v_tier.ticket_price_bdt_atomic,
      'eligible_profiles',v_count,
      'safe_eligible_profiles',v_safe,
      'required',cardinality(v_missing),
      'missing_ranks',to_jsonb(v_missing)
    ));

    if cardinality(v_missing)>0 then
      select coalesce(array_agg(profile_id),array[]::uuid[])
        into v_used_profiles
      from (
        select unnest(v_profiles) profile_id
        where not (profile_id=any(v_used_profiles))
      ) safe_profiles;
    end if;
  end loop;

  return jsonb_build_object(
    'draw_id',p_draw_id,'currency',p_currency,
    'ready',(v_ready and v_required>0),
    'available_total',v_total,'required_total',v_required,'tiers',v_rows
  );
end;
$function$;
revoke all on function public.winner_admin_currency_precheck_v3(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.winner_admin_currency_precheck_v3(uuid,uuid,text) to service_role;

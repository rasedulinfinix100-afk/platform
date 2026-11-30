-- Winner rank, individual Ticket IDs, manual/random ticket linkage, and public ticket verification.
-- Additive only. Existing Financial Functions, ticket purchase RPCs, and legacy winner RPCs remain unchanged.
begin;

create table public.ticket_registry (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique default ('LT-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,16))),
  draw_id uuid not null references public.ticket_draws(id) on delete restrict,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  purchase_id uuid references public.ticket_purchases(id) on delete restrict,
  purchase_number_id bigint unique references public.ticket_purchase_numbers(id) on delete restrict,
  ticket_number smallint not null check (ticket_number between 1 and 72),
  ticket_price_bdt_atomic bigint not null check (ticket_price_bdt_atomic > 0),
  ticket_source text not null check (ticket_source in ('purchase','manual')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint ticket_registry_draw_number_unique unique(draw_id,ticket_number),
  constraint ticket_registry_source_link_check check (
    (ticket_source='purchase' and purchase_id is not null and purchase_number_id is not null)
    or (ticket_source='manual' and purchase_id is null and purchase_number_id is null)
  )
);
create index ticket_registry_draw_price_idx on public.ticket_registry(draw_id,ticket_price_bdt_atomic);
create index ticket_registry_profile_idx on public.ticket_registry(profile_id,created_at desc);
create index ticket_registry_purchase_idx on public.ticket_registry(purchase_id);
alter table public.ticket_registry enable row level security;
revoke all on public.ticket_registry from public,anon,authenticated;
grant select,insert,update,delete on public.ticket_registry to service_role;

alter table public.ticket_winners
  add column ticket_registry_id uuid references public.ticket_registry(id) on delete restrict,
  add column winner_rank text,
  add column prize_amount_bdt_atomic bigint;
alter table public.ticket_winners
  add constraint ticket_winners_rank_check
    check (winner_rank is null or winner_rank in ('first','second','third')),
  add constraint ticket_winners_prize_amount_check
    check (prize_amount_bdt_atomic is null or prize_amount_bdt_atomic > 0);
create unique index ticket_winners_ticket_registry_unique
  on public.ticket_winners(ticket_registry_id) where ticket_registry_id is not null;
create unique index ticket_winners_draw_tier_rank_unique
  on public.ticket_winners(draw_id,ticket_price_bdt_atomic,winner_rank)
  where draw_id is not null and winner_rank is not null;

-- Backfill existing purchased ticket numbers (if any) with stable Ticket IDs.
insert into public.ticket_registry(
  draw_id,profile_id,purchase_id,purchase_number_id,ticket_number,ticket_price_bdt_atomic,ticket_source
)
select n.draw_id,pr.id,p.id,n.id,n.number,p.ticket_price_bdt_atomic,'purchase'
from public.ticket_purchase_numbers n
join public.ticket_purchases p on p.id=n.purchase_id
join public.profiles pr on pr.auth_user_id=p.user_id
on conflict do nothing;

-- Future purchases automatically receive one unique Ticket ID per selected number.
create function public.ticket_registry_after_purchase_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_purchase public.ticket_purchases%rowtype; v_profile_id uuid;
begin
  select * into v_purchase from public.ticket_purchases where id=new.purchase_id;
  if not found then raise exception 'ticket_purchase_not_found'; end if;
  select id into v_profile_id from public.profiles where auth_user_id=v_purchase.user_id;
  if v_profile_id is null then raise exception 'ticket_profile_not_found'; end if;
  insert into public.ticket_registry(
    draw_id,profile_id,purchase_id,purchase_number_id,ticket_number,ticket_price_bdt_atomic,ticket_source
  ) values(
    new.draw_id,v_profile_id,v_purchase.id,new.id,new.number,v_purchase.ticket_price_bdt_atomic,'purchase'
  );
  return new;
end;
$$;
create trigger ticket_registry_after_purchase_number
after insert on public.ticket_purchase_numbers
for each row execute function public.ticket_registry_after_purchase_number();

create function public.winner_admin_create_manual_v3(
  p_actor_user_id uuid,
  p_full_name text,
  p_mobile text,
  p_email text,
  p_ticket_price_bdt_atomic bigint,
  p_profile_created_at timestamptz,
  p_winner_at timestamptz,
  p_result_at timestamptz,
  p_draw_id uuid,
  p_ticket_number smallint,
  p_winner_rank text,
  p_notes text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid; v_winner_id uuid; v_customer_id text;
  v_ticket public.ticket_registry%rowtype;
  v_prize_amount bigint;
  v_mobile text:=nullif(btrim(coalesce(p_mobile,'')),'');
  v_email text:=nullif(lower(btrim(coalesce(p_email,''))),'');
begin
  if p_actor_user_id is null or not exists(
    select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  if p_full_name is null or length(btrim(p_full_name)) not between 2 and 120 then raise exception 'invalid_full_name'; end if;
  if v_mobile is not null and v_mobile !~ '^\+8801[3-9][0-9]{8}$' then raise exception 'invalid_mobile'; end if;
  if v_email is not null and (length(v_email)>254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then raise exception 'invalid_email'; end if;
  if p_ticket_price_bdt_atomic is null or p_ticket_price_bdt_atomic<=0 then raise exception 'invalid_ticket_price'; end if;
  if p_profile_created_at is null or p_winner_at is null or p_result_at is null then raise exception 'profile_winner_and_result_dates_required'; end if;
  if p_draw_id is null then raise exception 'draw_required_for_manual_winner'; end if;
  if p_ticket_number is null or p_ticket_number not between 1 and 72 then raise exception 'invalid_ticket_number'; end if;
  if p_winner_rank not in ('first','second','third') then raise exception 'invalid_winner_rank'; end if;
  if not exists(select 1 from public.ticket_draws d where d.id=p_draw_id) then raise exception 'draw_not_found'; end if;
  select case p_winner_rank when 'first' then first_prize_bdt_atomic when 'second' then second_prize_bdt_atomic else third_prize_bdt_atomic end
    into v_prize_amount
  from public.ticket_draw_prizes
  where draw_id=p_draw_id and ticket_price_bdt_atomic=p_ticket_price_bdt_atomic;
  if v_prize_amount is null or v_prize_amount<=0 then raise exception 'draw_prize_tier_not_configured'; end if;
  if v_mobile is not null and exists(select 1 from public.profiles p where p.mobile=v_mobile) then raise exception 'duplicate_profile_mobile'; end if;
  if v_email is not null and exists(select 1 from public.profiles p where lower(p.email)=v_email) then raise exception 'duplicate_profile_email'; end if;

  insert into public.profiles(id,auth_user_id,profile_source,full_name,mobile,email,account_status,created_at)
  values(gen_random_uuid(),null,'manual',btrim(p_full_name),v_mobile,v_email,'active',p_profile_created_at)
  returning id,customer_id into v_profile_id,v_customer_id;

  insert into public.ticket_registry(
    draw_id,profile_id,ticket_number,ticket_price_bdt_atomic,ticket_source,created_by
  ) values(p_draw_id,v_profile_id,p_ticket_number,p_ticket_price_bdt_atomic,'manual',p_actor_user_id)
  returning * into v_ticket;

  insert into public.ticket_winners(
    draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,winner_at,result_at,
    notes,created_by,ticket_registry_id,winner_rank,prize_amount_bdt_atomic
  ) values(
    p_draw_id,v_profile_id,'manual',null,p_ticket_price_bdt_atomic,p_winner_at,p_result_at,
    nullif(left(btrim(coalesce(p_notes,'')),1000),''),p_actor_user_id,v_ticket.id,p_winner_rank,v_prize_amount
  ) returning id into v_winner_id;

  insert into public.admin_audit_log(actor_user_id,target_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,null,'winner.manual.create.v3','ticket_winner',v_winner_id::text,
    jsonb_build_object('profile_id',v_profile_id,'customer_id',v_customer_id,'ticket_id',v_ticket.id,
      'ticket_code',v_ticket.ticket_code,'ticket_number',v_ticket.ticket_number,
      'ticket_price_bdt_atomic',p_ticket_price_bdt_atomic,'winner_rank',p_winner_rank,
      'prize_amount_bdt_atomic',v_prize_amount,'draw_id',p_draw_id,
      'profile_created_at',p_profile_created_at,'winner_at',p_winner_at,'result_at',p_result_at));
  return jsonb_build_object('winner_id',v_winner_id,'profile_id',v_profile_id,'customer_id',v_customer_id,
    'ticket_id',v_ticket.id,'ticket_code',v_ticket.ticket_code,'ticket_number',v_ticket.ticket_number,
    'winner_rank',p_winner_rank,'prize_amount_bdt_atomic',v_prize_amount);
end;
$$;

create function public.winner_admin_pick_random_v2(
  p_actor_user_id uuid,p_draw_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.ticket_draws%rowtype;
  v_tier public.ticket_draw_prizes%rowtype;
  v_ticket public.ticket_registry%rowtype;
  v_rank text;
  v_prize bigint;
  v_count integer:=0;
  v_results jsonb:='[]'::jsonb;
  v_winner_id uuid;
begin
  if p_actor_user_id is null or not exists(
    select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin'
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  select * into v_draw from public.ticket_draws where id=p_draw_id for update;
  if not found then raise exception 'draw_not_found'; end if;
  if v_draw.status<>'closed' then raise exception 'draw_must_be_closed'; end if;
  if exists(select 1 from public.ticket_winners w where w.draw_id=p_draw_id and w.winner_type='random') then
    raise exception 'random_winners_already_selected';
  end if;

  for v_tier in select * from public.ticket_draw_prizes where draw_id=p_draw_id order by ticket_price_bdt_atomic
  loop
    foreach v_rank in array array['first','second','third']
    loop
      if exists(select 1 from public.ticket_winners w where w.draw_id=p_draw_id
        and w.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic and w.winner_rank=v_rank) then
        continue;
      end if;
      select tr.* into v_ticket
      from public.ticket_registry tr
      where tr.draw_id=p_draw_id and tr.ticket_price_bdt_atomic=v_tier.ticket_price_bdt_atomic
        and tr.ticket_source='purchase'
        and not exists(select 1 from public.ticket_winners w where w.ticket_registry_id=tr.id)
      order by random() limit 1 for update skip locked;
      if not found then raise exception 'not_enough_eligible_tickets_for_all_prize_ranks'; end if;

      v_prize:=case v_rank when 'first' then v_tier.first_prize_bdt_atomic
        when 'second' then v_tier.second_prize_bdt_atomic else v_tier.third_prize_bdt_atomic end;
      insert into public.ticket_winners(
        draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,winner_at,result_at,
        created_by,ticket_registry_id,winner_rank,prize_amount_bdt_atomic
      ) values(
        p_draw_id,v_ticket.profile_id,'random',v_ticket.purchase_id,v_ticket.ticket_price_bdt_atomic,
        now(),v_draw.draw_at,p_actor_user_id,v_ticket.id,v_rank,v_prize
      ) returning id into v_winner_id;
      v_count:=v_count+1;
      v_results:=v_results||jsonb_build_array(jsonb_build_object(
        'winner_id',v_winner_id,'ticket_id',v_ticket.id,'ticket_code',v_ticket.ticket_code,
        'ticket_number',v_ticket.ticket_number,'ticket_price_bdt_atomic',v_ticket.ticket_price_bdt_atomic,
        'winner_rank',v_rank,'prize_amount_bdt_atomic',v_prize,'profile_id',v_ticket.profile_id
      ));
    end loop;
  end loop;
  if v_count=0 then raise exception 'no_eligible_ticket_purchases'; end if;
  update public.ticket_draws set status='drawn',updated_at=now() where id=p_draw_id;
  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'winner.random.pick.v2','ticket_draw',p_draw_id::text,
    jsonb_build_object('winner_count',v_count,'winners',v_results));
  return jsonb_build_object('draw_id',p_draw_id,'winner_count',v_count,'winners',v_results);
end;
$$;

create function public.ticket_verify_public(p_draw_id uuid,p_ticket_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_result jsonb;
begin
  if p_draw_id is null or p_ticket_code is null or p_ticket_code !~ '^LT-[A-F0-9]{16}$' then
    return jsonb_build_object('verified',false,'reason','invalid_ticket_reference');
  end if;
  select jsonb_build_object(
    'verified',true,
    'ticket_code',tr.ticket_code,
    'ticket_number',tr.ticket_number,
    'ticket_price_bdt_atomic',tr.ticket_price_bdt_atomic,
    'ticket_source',tr.ticket_source,
    'draw_id',d.id,
    'draw_name',d.draw_name,
    'draw_at',d.draw_at,
    'draw_status',d.status,
    'winner',w.id is not null,
    'winner_rank',w.winner_rank,
    'prize_amount_bdt_atomic',w.prize_amount_bdt_atomic,
    'result_at',w.result_at
  ) into v_result
  from public.ticket_registry tr
  join public.ticket_draws d on d.id=tr.draw_id
  left join public.ticket_winners w on w.ticket_registry_id=tr.id
  where tr.draw_id=p_draw_id and upper(tr.ticket_code)=upper(p_ticket_code);
  return coalesce(v_result,jsonb_build_object('verified',false,'reason','ticket_not_found'));
end;
$$;

revoke all on function public.ticket_registry_after_purchase_number() from public,anon,authenticated;
revoke all on function public.winner_admin_create_manual_v3(uuid,text,text,text,bigint,timestamptz,timestamptz,timestamptz,uuid,smallint,text,text) from public,anon,authenticated;
revoke all on function public.winner_admin_pick_random_v2(uuid,uuid) from public,anon,authenticated;
revoke all on function public.ticket_verify_public(uuid,text) from public;
grant execute on function public.winner_admin_create_manual_v3(uuid,text,text,text,bigint,timestamptz,timestamptz,timestamptz,uuid,smallint,text,text) to service_role;
grant execute on function public.winner_admin_pick_random_v2(uuid,uuid) to service_role;
grant execute on function public.ticket_verify_public(uuid,text) to anon,authenticated,service_role;

commit;

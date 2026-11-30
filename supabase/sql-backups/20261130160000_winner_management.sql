-- Winner management: preserve profiles.id for existing application references while allowing non-auth manual profiles.
begin;
alter table public.profiles add column if not exists auth_user_id uuid, add column if not exists profile_source text not null default 'registered';
update public.profiles set auth_user_id=id where auth_user_id is null;
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles add constraint profiles_auth_user_id_fkey foreign key (auth_user_id) references auth.users(id) on delete cascade;
create unique index if not exists profiles_auth_user_id_unique on public.profiles(auth_user_id) where auth_user_id is not null;
alter table public.profiles alter column mobile drop not null;
alter table public.profiles add constraint profiles_profile_source_check check (profile_source in ('registered','manual'));
create table if not exists public.ticket_winners (
 id uuid primary key default gen_random_uuid(),
 draw_id uuid null references public.ticket_draws(id) on delete restrict,
 profile_id uuid not null references public.profiles(id) on delete restrict,
 winner_type text not null check (winner_type in ('random','manual')),
 purchase_id uuid null references public.ticket_purchases(id) on delete restrict,
 ticket_price_bdt_atomic bigint not null check (ticket_price_bdt_atomic > 0),
 winner_at timestamptz not null default now(),
 notes text null,
 created_by uuid null references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 constraint ticket_winners_type_purchase_check check (
  (winner_type='random' and purchase_id is not null and draw_id is not null)
  or (winner_type='manual' and purchase_id is null)
 )
);
create unique index if not exists ticket_winners_draw_purchase_unique on public.ticket_winners(draw_id,purchase_id) where purchase_id is not null;
create index if not exists ticket_winners_profile_created_idx on public.ticket_winners(profile_id,winner_at desc);
create index if not exists ticket_winners_draw_created_idx on public.ticket_winners(draw_id,winner_at desc);
alter table public.ticket_winners enable row level security;

create or replace function public.winner_admin_create_manual(
 p_actor_user_id uuid,p_full_name text,p_mobile text,p_email text,p_ticket_price_bdt_atomic bigint,
 p_winner_at timestamptz default now(),p_draw_id uuid default null,p_notes text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_profile_id uuid; v_winner_id uuid; v_customer_id text;
begin
 if p_actor_user_id is null or not exists(select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin') then
  raise exception 'admin_required' using errcode='42501';
 end if;
 if p_full_name is null or length(btrim(p_full_name))<2 or length(btrim(p_full_name))>120 then raise exception 'invalid_full_name'; end if;
 if p_mobile is not null and btrim(p_mobile)<>'' and p_mobile !~ '^\+8801[3-9][0-9]{8}$' then raise exception 'invalid_mobile'; end if;
 if p_email is not null and btrim(p_email)<>'' and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then raise exception 'invalid_email'; end if;
 if p_ticket_price_bdt_atomic is null or p_ticket_price_bdt_atomic<=0 then raise exception 'invalid_ticket_price'; end if;
 if p_draw_id is not null and not exists(select 1 from public.ticket_draws d where d.id=p_draw_id) then raise exception 'draw_not_found'; end if;
 insert into public.profiles(id,auth_user_id,profile_source,full_name,mobile,email,account_status)
 values(gen_random_uuid(),null,'manual',btrim(p_full_name),nullif(btrim(coalesce(p_mobile,'')),''),nullif(lower(btrim(coalesce(p_email,''))),''),'active')
 returning id,customer_id into v_profile_id,v_customer_id;
 insert into public.ticket_winners(draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,winner_at,notes,created_by)
 values(p_draw_id,v_profile_id,'manual',null,p_ticket_price_bdt_atomic,coalesce(p_winner_at,now()),nullif(left(btrim(coalesce(p_notes,'')),1000),''),p_actor_user_id)
 returning id into v_winner_id;
 insert into public.admin_audit_log(actor_user_id,target_user_id,action,entity_type,entity_id,details)
 values(p_actor_user_id,null,'winner.manual.create','ticket_winner',v_winner_id::text,
 jsonb_build_object('profile_id',v_profile_id,'customer_id',v_customer_id,'ticket_price_bdt_atomic',p_ticket_price_bdt_atomic,'draw_id',p_draw_id));
 return jsonb_build_object('winner_id',v_winner_id,'profile_id',v_profile_id,'customer_id',v_customer_id);
end; $$;

create or replace function public.winner_admin_pick_random(p_actor_user_id uuid,p_draw_id uuid,p_winner_count integer default 1)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_draw public.ticket_draws%rowtype; v_count integer; v_ids uuid[];
begin
 if p_actor_user_id is null or not exists(select 1 from auth.users u where u.id=p_actor_user_id and u.raw_app_meta_data->>'role'='admin') then raise exception 'admin_required' using errcode='42501'; end if;
 if p_winner_count is null or p_winner_count<1 or p_winner_count>100 then raise exception 'invalid_winner_count'; end if;
 select * into v_draw from public.ticket_draws where id=p_draw_id for update;
 if not found then raise exception 'draw_not_found'; end if;
 if v_draw.status not in ('closed','drawn') then raise exception 'draw_must_be_closed'; end if;
 if exists(select 1 from public.ticket_winners w where w.draw_id=p_draw_id and w.winner_type='random') then raise exception 'random_winners_already_selected'; end if;
 with eligible as (
  select p.id purchase_id,p.user_id,p.ticket_price_bdt_atomic from public.ticket_purchases p
  join public.profiles pr on pr.auth_user_id=p.user_id where p.draw_id=p_draw_id order by random() limit p_winner_count
 ), inserted as (
  insert into public.ticket_winners(draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,winner_at,created_by)
  select p_draw_id,pr.id,'random',e.purchase_id,e.ticket_price_bdt_atomic,now(),p_actor_user_id
  from eligible e join public.profiles pr on pr.auth_user_id=e.user_id returning id,purchase_id,profile_id
 ) select count(*)::integer,array_agg(id) into v_count,v_ids from inserted;
 if coalesce(v_count,0)=0 then raise exception 'no_eligible_ticket_purchases'; end if;
 update public.ticket_draws set status='drawn',updated_at=now() where id=p_draw_id;
 insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
 values(p_actor_user_id,'winner.random.pick','ticket_draw',p_draw_id::text,jsonb_build_object('winner_count',v_count,'winner_ids',to_jsonb(v_ids)));
 return jsonb_build_object('draw_id',p_draw_id,'winner_count',v_count,'winner_ids',to_jsonb(v_ids));
end; $$;

revoke all on function public.winner_admin_create_manual(uuid,text,text,text,bigint,timestamptz,uuid,text) from public,anon,authenticated;
revoke all on function public.winner_admin_pick_random(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.winner_admin_create_manual(uuid,text,text,text,bigint,timestamptz,uuid,text) to service_role;
grant execute on function public.winner_admin_pick_random(uuid,uuid,integer) to service_role;
grant select,insert,update,delete on public.ticket_winners to service_role;
grant select,insert,update,delete on public.profiles to service_role;
commit;

-- Global Currency + Ticket Purchase core
-- Additive only: does not alter any existing financial function, table constraint, or ledger entry type.
-- Admin authorization is enforced by the dedicated Edge Function; these RPCs are service_role-only.
begin;

create table public.currency_rate_history (
  id uuid primary key default gen_random_uuid(),
  rate_bdt_per_usdt numeric(20,6) not null check (rate_bdt_per_usdt >= 0.000001 and rate_bdt_per_usdt <= 1000000),
  changed_by uuid not null references auth.users(id) on delete restrict,
  change_note text,
  created_at timestamptz not null default now()
);

create table public.currency_rate_settings (
  singleton boolean primary key default true check (singleton),
  active_rate_id uuid references public.currency_rate_history(id) on delete restrict,
  updated_at timestamptz not null default now()
);
insert into public.currency_rate_settings(singleton, active_rate_id) values (true, null);

create table public.ticket_draws (
  id uuid primary key default gen_random_uuid(),
  draw_name text not null,
  draw_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','open','closed','drawn','cancelled')),
  number_min smallint not null default 1 check (number_min >= 1),
  number_max smallint not null default 72 check (number_max >= number_min),
  numbers_per_purchase smallint not null default 11 check (numbers_per_purchase between 1 and 72),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ticket_draws_status_time_idx on public.ticket_draws(status, draw_at);

create table public.ticket_price_tiers (
  price_bdt_atomic bigint primary key check (price_bdt_atomic > 0),
  prize_pool_bdt_atomic bigint not null check (prize_pool_bdt_atomic > 0),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.ticket_price_tiers(price_bdt_atomic, prize_pool_bdt_atomic) values
  (1000,10000000),
  (2000,20000000),
  (5000,50000000),
  (10000,100000000),
  (20000,200000000),
  (50000,500000000),
  (100000,1000000000);

create table public.ticket_purchases (
  id uuid primary key default gen_random_uuid(),
  reference_no text not null unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  draw_id uuid not null references public.ticket_draws(id) on delete restrict,
  ticket_price_bdt_atomic bigint not null,
  prize_pool_bdt_atomic bigint not null,
  charged_currency text not null check (charged_currency in ('BDT','USDT')),
  charged_amount_atomic bigint not null check (charged_amount_atomic > 0),
  rate_history_id uuid references public.currency_rate_history(id) on delete restrict,
  rate_bdt_per_usdt_snapshot numeric(20,6),
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  constraint ticket_purchase_rate_snapshot_check check (
    (charged_currency='BDT') or
    (charged_currency='USDT' and rate_history_id is not null and rate_bdt_per_usdt_snapshot is not null and rate_bdt_per_usdt_snapshot > 0)
  ),
  constraint ticket_purchase_user_idempotency_unique unique(user_id, idempotency_key)
);
create index ticket_purchases_user_created_idx on public.ticket_purchases(user_id, created_at desc);
create index ticket_purchases_draw_created_idx on public.ticket_purchases(draw_id, created_at desc);

create table public.ticket_purchase_numbers (
  id bigint generated always as identity primary key,
  draw_id uuid not null references public.ticket_draws(id) on delete restrict,
  purchase_id uuid not null references public.ticket_purchases(id) on delete restrict,
  number smallint not null check (number between 1 and 72),
  created_at timestamptz not null default now(),
  constraint ticket_purchase_draw_number_unique unique(draw_id, number),
  constraint ticket_purchase_number_once unique(purchase_id, number)
);
create index ticket_purchase_numbers_purchase_idx on public.ticket_purchase_numbers(purchase_id);

create table public.ticket_purchase_ledger (
  id bigint generated always as identity primary key,
  purchase_id uuid not null unique references public.ticket_purchases(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  currency text not null check (currency in ('BDT','USDT')),
  amount_atomic bigint not null check (amount_atomic < 0),
  wallet_after_atomic bigint not null check (wallet_after_atomic >= 0),
  created_at timestamptz not null default now()
);
create index ticket_purchase_ledger_user_created_idx on public.ticket_purchase_ledger(user_id, created_at desc);

alter table public.currency_rate_history enable row level security;
alter table public.currency_rate_settings enable row level security;
alter table public.ticket_draws enable row level security;
alter table public.ticket_price_tiers enable row level security;
alter table public.ticket_purchases enable row level security;
alter table public.ticket_purchase_numbers enable row level security;
alter table public.ticket_purchase_ledger enable row level security;

revoke all on public.currency_rate_history, public.currency_rate_settings, public.ticket_draws,
  public.ticket_price_tiers, public.ticket_purchases, public.ticket_purchase_numbers,
  public.ticket_purchase_ledger from public, anon, authenticated;
grant all on public.currency_rate_history, public.currency_rate_settings, public.ticket_draws,
  public.ticket_price_tiers, public.ticket_purchases, public.ticket_purchase_numbers,
  public.ticket_purchase_ledger to service_role;
grant usage, select on sequence public.ticket_purchase_numbers_id_seq,
  public.ticket_purchase_ledger_id_seq to service_role;

create or replace function public.currency_admin_set_rate(
  p_actor_user_id uuid,
  p_rate_bdt_per_usdt numeric,
  p_change_note text default null
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare v_rate public.currency_rate_history%rowtype;
begin
  if p_actor_user_id is null then raise exception 'invalid_actor'; end if;
  if p_rate_bdt_per_usdt is null or p_rate_bdt_per_usdt < 0.000001 or p_rate_bdt_per_usdt > 1000000 then
    raise exception 'invalid_exchange_rate';
  end if;
  insert into public.currency_rate_history(rate_bdt_per_usdt, changed_by, change_note)
  values (round(p_rate_bdt_per_usdt,6), p_actor_user_id, nullif(left(btrim(coalesce(p_change_note,'')),500),''))
  returning * into v_rate;

  update public.currency_rate_settings
    set active_rate_id=v_rate.id, updated_at=now()
    where singleton=true;
  if not found then
    insert into public.currency_rate_settings(singleton,active_rate_id) values(true,v_rate.id);
  end if;

  insert into public.admin_audit_log(actor_user_id,action,entity_type,entity_id,details)
  values(p_actor_user_id,'currency.rate.updated','currency_rate',v_rate.id::text,
    jsonb_build_object('rate_bdt_per_usdt',v_rate.rate_bdt_per_usdt,'change_note',v_rate.change_note));

  return jsonb_build_object(
    'rate_id',v_rate.id,
    'rate_bdt_per_usdt',v_rate.rate_bdt_per_usdt,
    'created_at',v_rate.created_at
  );
end;
$$;

create or replace function public.ticket_purchase_create(
  p_user_id uuid,
  p_draw_id uuid,
  p_ticket_price_bdt_atomic bigint,
  p_currency text,
  p_numbers integer[],
  p_idempotency_key text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  v_tier public.ticket_price_tiers%rowtype;
  v_draw public.ticket_draws%rowtype;
  v_rate public.currency_rate_history%rowtype;
  v_rate_id uuid;
  v_purchase public.ticket_purchases%rowtype;
  v_wallet public.wallet_accounts%rowtype;
  v_charge bigint;
  v_numbers_count integer;
  v_existing public.ticket_purchases%rowtype;
  v_reference text;
begin
  if p_user_id is null or p_draw_id is null then raise exception 'invalid_purchase_request'; end if;
  if p_currency not in ('BDT','USDT') then raise exception 'invalid_currency'; end if;
  if p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 8 and 120 then raise exception 'invalid_idempotency_key'; end if;
  if p_numbers is null then raise exception 'invalid_ticket_numbers'; end if;

  select * into v_existing from public.ticket_purchases
   where user_id=p_user_id and idempotency_key=p_idempotency_key;
  if found then
    return jsonb_build_object('purchase_id',v_existing.id,'reference_no',v_existing.reference_no,
      'currency',v_existing.charged_currency,'charged_amount_atomic',v_existing.charged_amount_atomic,
      'status','completed','idempotent_replay',true);
  end if;

  select * into v_tier from public.ticket_price_tiers
   where price_bdt_atomic=p_ticket_price_bdt_atomic and enabled=true;
  if not found then raise exception 'ticket_price_unavailable'; end if;

  select * into v_draw from public.ticket_draws
   where id=p_draw_id and status='open' and draw_at>now()
   for share;
  if not found then raise exception 'ticket_draw_unavailable'; end if;

  v_numbers_count := cardinality(p_numbers);
  if v_numbers_count <> v_draw.numbers_per_purchase
     or (select count(distinct num) from unnest(p_numbers) as nums(num)) <> v_numbers_count
     or exists(select 1 from unnest(p_numbers) as nums(num) where num < v_draw.number_min or num > v_draw.number_max) then
    raise exception 'invalid_ticket_numbers';
  end if;

  if p_currency='BDT' then
    v_charge := v_tier.price_bdt_atomic;
  else
    select h.* into v_rate
      from public.currency_rate_settings s
      join public.currency_rate_history h on h.id=s.active_rate_id
      where s.singleton=true
      for share of s, h;
    if not found then raise exception 'usdt_rate_not_configured'; end if;
    v_rate_id := v_rate.id;
    v_charge := round((v_tier.price_bdt_atomic::numeric / 100)
      / v_rate.rate_bdt_per_usdt * 1000000)::bigint;
    if v_charge <= 0 then raise exception 'invalid_converted_amount'; end if;
  end if;

  insert into public.wallet_accounts(user_id,currency)
    values(p_user_id,p_currency) on conflict(user_id,currency) do nothing;
  select * into v_wallet from public.wallet_accounts
    where user_id=p_user_id and currency=p_currency for update;
  if v_wallet.available_atomic < v_charge then raise exception 'insufficient_available_balance'; end if;

  v_reference := 'TKT' || to_char(clock_timestamp() at time zone 'UTC','YYMMDD')
    || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));

  insert into public.ticket_purchases(
    reference_no,user_id,draw_id,ticket_price_bdt_atomic,prize_pool_bdt_atomic,
    charged_currency,charged_amount_atomic,rate_history_id,rate_bdt_per_usdt_snapshot,idempotency_key
  ) values (
    v_reference,p_user_id,p_draw_id,v_tier.price_bdt_atomic,v_tier.prize_pool_bdt_atomic,
    p_currency,v_charge,v_rate_id,case when p_currency='USDT' then v_rate.rate_bdt_per_usdt else null end,
    btrim(p_idempotency_key)
  ) returning * into v_purchase;

  insert into public.ticket_purchase_numbers(draw_id,purchase_id,number)
    select p_draw_id,v_purchase.id,num::smallint from unnest(p_numbers) as nums(num) order by num;

  update public.wallet_accounts
    set available_atomic=available_atomic-v_charge, updated_at=now()
    where user_id=p_user_id and currency=p_currency
    returning * into v_wallet;

  insert into public.ticket_purchase_ledger(
    purchase_id,user_id,currency,amount_atomic,wallet_after_atomic
  ) values(v_purchase.id,p_user_id,p_currency,-v_charge,v_wallet.available_atomic);

  return jsonb_build_object(
    'purchase_id',v_purchase.id,'reference_no',v_purchase.reference_no,
    'currency',v_purchase.charged_currency,'charged_amount_atomic',v_purchase.charged_amount_atomic,
    'ticket_price_bdt_atomic',v_purchase.ticket_price_bdt_atomic,
    'prize_pool_bdt_atomic',v_purchase.prize_pool_bdt_atomic,
    'rate_bdt_per_usdt',v_purchase.rate_bdt_per_usdt_snapshot,
    'status','completed','idempotent_replay',false
  );
exception
  when unique_violation then
    if exists(select 1 from public.ticket_purchases where user_id=p_user_id and idempotency_key=p_idempotency_key) then
      select * into v_existing from public.ticket_purchases
       where user_id=p_user_id and idempotency_key=p_idempotency_key;
      return jsonb_build_object('purchase_id',v_existing.id,'reference_no',v_existing.reference_no,
        'currency',v_existing.charged_currency,'charged_amount_atomic',v_existing.charged_amount_atomic,
        'status','completed','idempotent_replay',true);
    end if;
    raise exception 'ticket_number_unavailable';
end;
$$;

revoke all on function public.currency_admin_set_rate(uuid,numeric,text) from public, anon, authenticated;
revoke all on function public.ticket_purchase_create(uuid,uuid,bigint,text,integer[],text) from public, anon, authenticated;
grant execute on function public.currency_admin_set_rate(uuid,numeric,text) to service_role;
grant execute on function public.ticket_purchase_create(uuid,uuid,bigint,text,integer[],text) to service_role;

commit;

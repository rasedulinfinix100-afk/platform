-- Game Lobby v2: isolated multi-banner support.
-- Additive only: no existing table, SQL function, trigger, policy, or lottery logic is altered.
begin;

create table if not exists public.game_lobby_banners (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_lobby_banners_image_length check (char_length(btrim(image_url)) between 1 and 2048),
  constraint game_lobby_banners_sort_order_range check (sort_order between -100000 and 100000)
);

create index if not exists game_lobby_banners_active_sort_idx
  on public.game_lobby_banners (is_active, sort_order, created_at);

-- Preserve the existing single banner as the first carousel item.
insert into public.game_lobby_banners (image_url, sort_order, is_active)
select coalesce(
  (select banner_url from public.game_lobby_settings where singleton = true limit 1),
  '/platform/images/ticket-banners.avif'
), 0, true
where not exists (select 1 from public.game_lobby_banners);

alter table public.game_lobby_banners enable row level security;
revoke all on table public.game_lobby_banners from public, anon, authenticated;
grant all on table public.game_lobby_banners to service_role;

comment on table public.game_lobby_banners is
  'Isolated Game Lobby carousel banners; all reads and writes are mediated by the game-lobby Edge Function.';

commit;

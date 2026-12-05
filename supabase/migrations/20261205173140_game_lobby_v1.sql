-- Game Lobby v1: isolated schema for public categories, thumbnail-only games, and banner settings.
-- This migration is additive. It does not alter or replace any existing table, SQL function, trigger, or policy.

begin;

create table if not exists public.game_lobby_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_lobby_categories_name_length check (char_length(btrim(name)) between 1 and 60),
  constraint game_lobby_categories_sort_order_range check (sort_order between -100000 and 100000)
);

create unique index if not exists game_lobby_categories_name_lower_uidx
  on public.game_lobby_categories (lower(name));

create table if not exists public.game_lobby_games (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.game_lobby_categories(id) on delete restrict,
  admin_title text not null,
  thumbnail_url text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_lobby_games_title_length check (char_length(btrim(admin_title)) between 1 and 80),
  constraint game_lobby_games_thumbnail_length check (char_length(btrim(thumbnail_url)) between 1 and 2048),
  constraint game_lobby_games_sort_order_range check (sort_order between -100000 and 100000)
);

create index if not exists game_lobby_games_category_active_sort_idx
  on public.game_lobby_games (category_id, is_active, sort_order, created_at);

create table if not exists public.game_lobby_settings (
  singleton boolean primary key default true check (singleton),
  banner_url text not null default '/platform/images/ticket-banners.avif',
  updated_by uuid null references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint game_lobby_settings_banner_length check (char_length(btrim(banner_url)) between 1 and 2048)
);

insert into public.game_lobby_settings (singleton, banner_url)
values (true, '/platform/images/ticket-banners.avif')
on conflict (singleton) do nothing;

alter table public.game_lobby_categories enable row level security;
alter table public.game_lobby_games enable row level security;
alter table public.game_lobby_settings enable row level security;

revoke all on table public.game_lobby_categories from public, anon, authenticated;
revoke all on table public.game_lobby_games from public, anon, authenticated;
revoke all on table public.game_lobby_settings from public, anon, authenticated;

grant all on table public.game_lobby_categories to service_role;
grant all on table public.game_lobby_games to service_role;
grant all on table public.game_lobby_settings to service_role;

comment on table public.game_lobby_categories is 'Isolated categories for the public Game Lobby; managed only through the game-lobby Edge Function.';
comment on table public.game_lobby_games is 'Isolated thumbnail-only Game Lobby entries; admin_title is not rendered on public cards.';
comment on table public.game_lobby_settings is 'Singleton Game Lobby presentation settings, including the featured banner URL.';

commit;

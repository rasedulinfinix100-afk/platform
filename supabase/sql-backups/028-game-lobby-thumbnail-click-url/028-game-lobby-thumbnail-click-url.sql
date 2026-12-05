-- Game Lobby: optional per-card destination URL.
-- Additive only. Existing game rows remain valid with NULL click_url.
begin;
alter table public.game_lobby_games
  add column if not exists click_url text null;
comment on column public.game_lobby_games.click_url is
  'Optional destination for the public Game Lobby card. NULL keeps the card non-navigating.';
commit;

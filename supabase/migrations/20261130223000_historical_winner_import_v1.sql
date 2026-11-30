-- Historical Winner Import v1
-- Additive-only schema. Does not alter, replace, drop, or rename existing SQL functions.
-- Historical rows intentionally do not fabricate ticket numbers or link to a future live draw.

create schema if not exists private;

create table if not exists private.historical_winner_import_batches (
  id uuid primary key default gen_random_uuid(),
  source_label text not null default 'handwritten_notebook',
  status text not null default 'draft'
    check (status in ('draft','validated','imported','failed')),
  created_by uuid not null references auth.users(id) on delete restrict,
  row_count integer not null default 0 check (row_count >= 0),
  imported_count integer not null default 0 check (imported_count >= 0),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  notes text,
  check (imported_count <= row_count)
);

create table if not exists private.historical_winner_import_rows (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references private.historical_winner_import_batches(id) on delete cascade,
  row_number integer not null check (row_number > 0),
  raw_input jsonb not null,
  winner_name text,
  mobile text,
  draw_name text,
  winner_rank text check (winner_rank is null or winner_rank in ('first','second','third')),
  ticket_price_bdt_atomic bigint check (ticket_price_bdt_atomic is null or ticket_price_bdt_atomic > 0),
  winner_at timestamptz,
  prize_amount_bdt_atomic bigint check (prize_amount_bdt_atomic is null or prize_amount_bdt_atomic > 0),
  status text not null default 'pending'
    check (status in ('pending','valid','duplicate','imported','error')),
  error_message text,
  historical_winner_id uuid,
  created_at timestamptz not null default now(),
  unique (batch_id, row_number)
);

create table if not exists private.historical_winners (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references private.historical_winner_import_batches(id) on delete restrict,
  import_row_id uuid not null unique references private.historical_winner_import_rows(id) on delete restrict,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  winner_name text not null check (length(btrim(winner_name)) between 2 and 120),
  mobile text not null check (mobile ~ '^\\+8801[3-9][0-9]{8}$'),
  draw_name text not null check (length(btrim(draw_name)) between 2 and 120),
  winner_rank text not null check (winner_rank in ('first','second','third')),
  ticket_price_bdt_atomic bigint not null check (ticket_price_bdt_atomic > 0),
  prize_amount_bdt_atomic bigint not null check (prize_amount_bdt_atomic > 0),
  winner_at timestamptz not null,
  source_timezone text not null default 'Asia/Dhaka',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (mobile, draw_name, winner_at, winner_rank)
);

create index if not exists historical_winner_import_rows_batch_status_idx
  on private.historical_winner_import_rows (batch_id, status, row_number);
create index if not exists historical_winners_winner_at_idx
  on private.historical_winners (winner_at desc);
create index if not exists historical_winners_ticket_rank_idx
  on private.historical_winners (ticket_price_bdt_atomic, winner_rank, winner_at desc);

alter table private.historical_winner_import_batches enable row level security;
alter table private.historical_winner_import_rows enable row level security;
alter table private.historical_winners enable row level security;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;
revoke all on all tables in schema private from public, anon, authenticated;
grant select, insert, update, delete on
  private.historical_winner_import_batches,
  private.historical_winner_import_rows,
  private.historical_winners
to service_role;

comment on table private.historical_winners is
  'Verified historical winner records. Ticket numbers are intentionally not stored when the original notebook did not provide them; do not link these rows to a current/future ticket_draws record.';

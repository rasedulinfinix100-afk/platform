-- Notification System v1
-- Additive only: does not alter or replace existing financial, ticket, wallet or winner functions.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('automatic','manual')),
  event_key text unique,
  category text not null check (category in ('deposit','withdrawal','ticket','winner','announcement','system')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  audience text not null default 'user' check (audience in ('all','user')),
  target_user_id uuid,
  status text not null default 'published' check (status in ('draft','scheduled','published','hidden')),
  publish_at timestamptz not null default now(),
  expires_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notifications_audience_target_check check (
    (audience = 'all' and target_user_id is null) or
    (audience = 'user' and target_user_id is not null)
  ),
  constraint notifications_expiry_check check (expires_at is null or expires_at > publish_at)
);

create index if not exists notifications_visible_idx
  on public.notifications (status, publish_at desc, created_at desc);
create index if not exists notifications_target_idx
  on public.notifications (target_user_id, status, publish_at desc);
create index if not exists notifications_category_idx
  on public.notifications (category, created_at desc);

create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);
create index if not exists notification_reads_user_idx
  on public.notification_reads (user_id, read_at desc);

alter table public.notifications enable row level security;
alter table public.notification_reads enable row level security;

revoke all on public.notifications from public, anon, authenticated;
revoke all on public.notification_reads from public, anon, authenticated;
grant select, insert, update, delete on public.notifications to service_role;
grant select, insert, update, delete on public.notification_reads to service_role;

create or replace function public.notification_emit_v1(
  p_user_id uuid,
  p_event_key text,
  p_category text,
  p_title text,
  p_message text,
  p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_event_key is null or p_category is null then
    return;
  end if;

  insert into public.notifications (
    source, event_key, category, title, message,
    audience, target_user_id, status, publish_at, metadata
  ) values (
    'automatic', p_event_key, p_category, left(coalesce(p_title, 'Notification'), 160),
    left(coalesce(p_message, 'You have a new notification.'), 2000),
    'user', p_user_id, 'published', now(), coalesce(p_metadata, '{}'::jsonb)
  )
  on conflict (event_key) do nothing;
exception when others then
  -- Notifications must never block the underlying financial/ticket/winner transaction.
  raise warning 'notification_emit_v1 failed for event %: %', p_event_key, sqlerrm;
  return;
end;
$$;

revoke all on function public.notification_emit_v1(uuid,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.notification_emit_v1(uuid,text,text,text,text,jsonb) to service_role;


create or replace function public.notification_on_deposit_status_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and new.status = 'approved' then
    perform public.notification_emit_v1(
      new.user_id,
      'deposit:' || new.id::text || ':approved',
      'deposit',
      'Deposit Approved',
      'Your deposit request ' || new.reference_no || ' has been approved.',
      jsonb_build_object('request_id', new.id, 'reference_no', new.reference_no, 'currency', new.currency)
    );
  end if;
  return new;
exception when others then
  raise warning 'notification_on_deposit_status_v1 failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notification_on_withdrawal_status_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_message text;
begin
  if new.status is distinct from old.status and new.status in ('approved','rejected') then
    v_title := case when new.status = 'approved' then 'Withdrawal Approved' else 'Withdrawal Rejected' end;
    v_message := 'Your withdrawal request ' || new.reference_no ||
      case when new.status = 'approved' then ' has been approved.' else ' was rejected.' end;
    perform public.notification_emit_v1(
      new.user_id,
      'withdrawal:' || new.id::text || ':' || new.status,
      'withdrawal',
      v_title,
      v_message,
      jsonb_build_object('request_id', new.id, 'reference_no', new.reference_no, 'status', new.status, 'currency', new.currency)
    );
  end if;
  return new;
exception when others then
  raise warning 'notification_on_withdrawal_status_v1 failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notification_on_ticket_purchase_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notification_emit_v1(
    new.user_id,
    'ticket-purchase:' || new.id::text,
    'ticket',
    'Ticket Purchase Confirmed',
    'Your ticket purchase ' || new.reference_no || ' has been confirmed.',
    jsonb_build_object('purchase_id', new.id, 'reference_no', new.reference_no, 'draw_id', new.draw_id, 'currency', new.charged_currency)
  );
  return new;
exception when others then
  raise warning 'notification_on_ticket_purchase_v1 failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notification_on_winner_insert_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rank text;
begin
  v_rank := coalesce(new.winner_rank, new.winner_type, 'winner');
  perform public.notification_emit_v1(
    new.profile_id,
    'winner-result:' || new.id::text,
    'winner',
    'Winner Result Published',
    'A winner result has been recorded for your account. Rank: ' || v_rank || '.',
    jsonb_build_object('winner_id', new.id, 'draw_id', new.draw_id, 'winner_rank', new.winner_rank, 'prize_amount_bdt_atomic', new.prize_amount_bdt_atomic)
  );
  return new;
exception when others then
  raise warning 'notification_on_winner_insert_v1 failed: %', sqlerrm;
  return new;
end;
$$;

-- Trigger-only handlers: prevent direct invocation by API roles.
revoke all on function public.notification_on_deposit_status_v1() from public, anon, authenticated;
revoke all on function public.notification_on_withdrawal_status_v1() from public, anon, authenticated;
revoke all on function public.notification_on_ticket_purchase_v1() from public, anon, authenticated;
revoke all on function public.notification_on_winner_insert_v1() from public, anon, authenticated;

drop trigger if exists trg_notification_deposit_status_v1 on public.deposit_requests;
create trigger trg_notification_deposit_status_v1
after update of status on public.deposit_requests
for each row execute function public.notification_on_deposit_status_v1();

drop trigger if exists trg_notification_withdrawal_status_v1 on public.withdrawal_requests;
create trigger trg_notification_withdrawal_status_v1
after update of status on public.withdrawal_requests
for each row execute function public.notification_on_withdrawal_status_v1();

drop trigger if exists trg_notification_ticket_purchase_v1 on public.ticket_purchases;
create trigger trg_notification_ticket_purchase_v1
after insert on public.ticket_purchases
for each row execute function public.notification_on_ticket_purchase_v1();

drop trigger if exists trg_notification_winner_insert_v1 on public.ticket_winners;
create trigger trg_notification_winner_insert_v1
after insert on public.ticket_winners
for each row execute function public.notification_on_winner_insert_v1();

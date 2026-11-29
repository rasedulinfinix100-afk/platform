-- Permit a controlled failure terminal state for approved withdrawals.
alter table public.withdrawal_requests
  drop constraint if exists withdrawal_requests_status_check;
alter table public.withdrawal_requests
  add constraint withdrawal_requests_status_check
  check (status = any (array['pending','approved','rejected','paid','failed','cancelled']::text[]));

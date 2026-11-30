-- Restrict Winner History table privileges to trusted service-role operations only.
begin;
revoke all on table public.ticket_winners from public, anon, authenticated;
grant select, insert, update, delete on table public.ticket_winners to service_role;
commit;

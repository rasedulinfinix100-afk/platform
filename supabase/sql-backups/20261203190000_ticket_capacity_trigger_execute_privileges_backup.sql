-- BACKUP ONLY — before restricting direct execution of the capacity trigger function.
-- The function is attached to ticket_purchases as a trigger and must not be exposed as an RPC.
-- This file is not a rollback script; it records the intended privilege correction.
REVOKE ALL ON FUNCTION public.ticket_draw_enforce_purchase_limit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ticket_draw_enforce_purchase_limit() TO service_role;

-- Restrict direct API execution of the SECURITY DEFINER trigger function.
-- Trigger execution continues to work; the function is not intended as an RPC endpoint.
REVOKE ALL ON FUNCTION public.ticket_draw_enforce_purchase_limit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ticket_draw_enforce_purchase_limit() TO service_role;

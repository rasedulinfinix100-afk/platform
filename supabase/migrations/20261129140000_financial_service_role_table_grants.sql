-- Migration 014: grant the financial Edge Function its required table privileges.
-- RLS remains enabled. No privileges are granted to anon or authenticated.
GRANT SELECT, INSERT, UPDATE ON TABLE public.financial_payment_methods TO service_role;
GRANT SELECT ON TABLE public.deposit_requests TO service_role;
GRANT SELECT ON TABLE public.withdrawal_requests TO service_role;
GRANT SELECT ON TABLE public.wallet_ledger TO service_role;

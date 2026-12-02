-- Service Gov Fee gate: allow the Edge Function service role to read wallet balances.
-- Narrow privilege change only; does not grant access to anon/authenticated or alter RLS.
GRANT SELECT ON TABLE public.wallet_accounts TO service_role;

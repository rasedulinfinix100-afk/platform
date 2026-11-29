-- Migration 018: remove the legacy cross-link between withdrawal minimum and deposit maximum.
-- Migration 017 now validates withdrawal minimum against withdrawal maximum instead.

begin;

alter table public.financial_payment_methods
  drop constraint financial_payment_methods_withdrawal_min_check;

commit;

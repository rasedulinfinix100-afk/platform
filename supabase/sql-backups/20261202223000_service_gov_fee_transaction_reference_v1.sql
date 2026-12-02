-- Service Gov Fee payment transaction reference
-- Additive only: preserve all existing rows and function definitions.
alter table public.service_gov_fee_payments
  add column if not exists transaction_reference text;

comment on column public.service_gov_fee_payments.transaction_reference
  is 'User-submitted transaction/reference ID for the external Service Gov Fee payment.';

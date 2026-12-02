-- Store the selected display/payment currency and its exact payable amount for each Service Gov Fee payment.
-- Existing BDT fee snapshots remain authoritative and unchanged.
alter table public.service_gov_fee_payments
  add column if not exists payment_currency text not null default 'BDT' check (payment_currency in ('BDT','USDT')),
  add column if not exists payment_amount_atomic bigint;

comment on column public.service_gov_fee_payments.payment_currency is 'Currency selected by the user when submitting this external Service Gov Fee payment.';
comment on column public.service_gov_fee_payments.payment_amount_atomic is 'Payable amount in payment_currency atomic units, calculated using the current Admin exchange rate at submission.';

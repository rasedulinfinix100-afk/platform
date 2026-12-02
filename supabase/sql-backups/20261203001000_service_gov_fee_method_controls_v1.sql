-- Service Gov Fee payment-method visibility and availability controls.
-- Additive only; existing settings, payments, and function definitions are preserved.
alter table public.service_gov_fee_settings
  add column if not exists payment_method_controls jsonb not null
  default '{"bank":true,"bkash1":true,"bkash2":true,"bkash3":true}'::jsonb;

comment on column public.service_gov_fee_settings.payment_method_controls
  is 'Admin-controlled visibility and availability for Service Gov Fee payment methods; true means enabled and visible.';

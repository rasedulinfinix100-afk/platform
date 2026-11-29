-- Migration 015: add admin-managed payment method branding and USDT QR image URLs.
-- Existing payment method rows remain valid; new URL fields are nullable.
ALTER TABLE public.financial_payment_methods
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS qr_image_url text;

ALTER TABLE public.financial_payment_methods
  ADD CONSTRAINT financial_payment_methods_logo_url_https_check
    CHECK (logo_url IS NULL OR logo_url ~ '^https://[^[:space:]]+$'),
  ADD CONSTRAINT financial_payment_methods_qr_image_url_https_check
    CHECK (qr_image_url IS NULL OR qr_image_url ~ '^https://[^[:space:]]+$');

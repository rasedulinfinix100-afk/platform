-- Lotto BD historical SQL backup
-- Source: Supabase Explorer Notebook export
-- Notebook: SQL Backup - mobile identity mapping for password auth
-- Notebook ID: 8b1a7bdf-7315-461c-829b-889fe4326276
-- Exported: 2026-11-29
-- Notebook status: Query has not been run in this notebook.
-- Project history and live schema confirm the mobile mapping is present.
-- Recovery copy only. Do NOT re-run on production.

ALTER TABLE public.profiles
ADD COLUMN mobile text NOT NULL
CONSTRAINT profiles_mobile_format_check
CHECK (mobile ~ '^\+8801[3-9][0-9]{8}$');

ALTER TABLE public.profiles
ADD CONSTRAINT profiles_mobile_key UNIQUE (mobile);

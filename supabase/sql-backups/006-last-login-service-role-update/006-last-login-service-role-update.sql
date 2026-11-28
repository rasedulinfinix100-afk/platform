-- Lotto BD SQL backup
-- Feature: Last Login service_role column UPDATE permission
-- Project: vdmvgafybznsdyfartfo
-- Created: 2026-11-29
-- Purpose: Allow the trusted Auth/login Edge Function (service_role) to update
-- only the four Last Login metadata columns on public.profiles.
-- Safety: Does not grant UPDATE to anon, authenticated, or PUBLIC.
-- Validation: Confirmed all four columns exist and service_role currently lacks
-- UPDATE on them. This exact script must be backed up before production execution.

BEGIN;

GRANT UPDATE (
  last_login_at,
  last_login_ip,
  last_login_browser,
  last_login_device_model
) ON TABLE public.profiles TO service_role;

COMMIT;

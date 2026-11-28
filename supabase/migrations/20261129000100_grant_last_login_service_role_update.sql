-- Lotto BD migration
-- Feature: Last Login service_role column UPDATE permission
-- Project: vdmvgafybznsdyfartfo
-- This grants UPDATE only on the four Last Login metadata columns.
-- The exact production SQL is backed up at:
-- supabase/sql-backups/006-last-login-service-role-update/006-last-login-service-role-update.sql

BEGIN;

GRANT UPDATE (
  last_login_at,
  last_login_ip,
  last_login_browser,
  last_login_device_model
) ON TABLE public.profiles TO service_role;

COMMIT;

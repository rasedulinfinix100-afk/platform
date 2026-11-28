-- Lotto BD historical SQL backup
-- Source: Supabase Explorer Notebook export
-- Notebook: SQL Backup - profiles service_role permissions
-- Notebook ID: b92a81c9-600e-40b0-9b02-0c3bfb6875b6
-- Exported: 2026-11-29
-- Notebook status: Query has not been run in this notebook.
-- Project history records this permission repair as applied and verified.
-- Recovery copy only. Do NOT re-run on production.

GRANT INSERT, SELECT ON TABLE public.profiles TO service_role;

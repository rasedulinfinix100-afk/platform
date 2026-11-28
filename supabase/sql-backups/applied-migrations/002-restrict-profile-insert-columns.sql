-- Lotto BD applied migration backup
-- Version: 20261128061936
-- Name: restrict_profile_insert_columns
-- Project: vdmvgafybznsdyfartfo
-- Source: exact statements recorded in supabase_migrations.schema_migrations
-- Status: ALREADY APPLIED. Recovery copy only; NEVER re-run on production.

REVOKE INSERT ON TABLE public.profiles FROM authenticated;
GRANT INSERT (id, full_name) ON TABLE public.profiles TO authenticated;

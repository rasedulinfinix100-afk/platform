-- Random 8-digit Customer IDs for existing and future profiles.
-- Additive change only: preserve all existing functions, triggers, policies, grants and constraints.
-- Uses an isolated generator function; the existing updated_at trigger is not replaced.

BEGIN;

CREATE FUNCTION public.generate_customer_id()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  candidate text;
BEGIN
  -- Serialize ID allocation so concurrent registrations cannot choose the same free ID.
  PERFORM pg_catalog.pg_advisory_xact_lock(83528372);

  LOOP
    candidate :=
      (pg_catalog.floor(pg_catalog.random() * 90000000)::bigint + 10000000)::text;

    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.customer_id = candidate
    );
  END LOOP;

  RETURN candidate;
END;
$function$;

-- Only the trusted registration backend may invoke this SECURITY DEFINER function.
REVOKE ALL ON FUNCTION public.generate_customer_id() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.generate_customer_id() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_customer_id() TO service_role;

-- Reassign existing IDs. The existing UNIQUE and format CHECK constraints remain active.
UPDATE public.profiles
SET customer_id = public.generate_customer_id();

-- Future profile inserts that omit customer_id use the same random generator.
ALTER TABLE public.profiles
  ALTER COLUMN customer_id
  SET DEFAULT public.generate_customer_id();

COMMIT;

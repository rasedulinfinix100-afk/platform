-- Customer ID: assign every profile a permanent 8-digit ID.
-- Safe additive migration: does not replace or modify existing functions/triggers/policies.
BEGIN;

CREATE SEQUENCE public.profiles_customer_id_seq
  AS bigint
  START WITH 10000000
  INCREMENT BY 1
  MINVALUE 10000000
  MAXVALUE 99999999
  NO CYCLE;

ALTER TABLE public.profiles
  ADD COLUMN customer_id text;

UPDATE public.profiles
SET customer_id = nextval('public.profiles_customer_id_seq')::text
WHERE customer_id IS NULL;

ALTER SEQUENCE public.profiles_customer_id_seq
  OWNED BY public.profiles.customer_id;

ALTER TABLE public.profiles
  ALTER COLUMN customer_id
  SET DEFAULT nextval('public.profiles_customer_id_seq'::regclass)::text;

ALTER TABLE public.profiles
  ALTER COLUMN customer_id SET NOT NULL;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_customer_id_format_check
  CHECK (customer_id ~ '^[1-9][0-9]{7}$');

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_customer_id_key UNIQUE (customer_id);

-- The registration Edge Function uses service_role to INSERT profiles.
-- Keep sequence access server-side; do not grant it to anon/authenticated.
GRANT USAGE, SELECT ON SEQUENCE public.profiles_customer_id_seq TO service_role;

COMMIT;

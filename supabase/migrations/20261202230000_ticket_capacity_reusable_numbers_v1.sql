-- Ticket capacity and reusable draw numbers.
-- Additive schema + new trigger/RPC only. Existing purchase SQL functions are untouched.
-- Initial limit: 5,000 ticket purchases per draw.
-- Same number may appear on multiple different tickets in one draw.
-- Duplicate numbers inside one ticket remain prohibited by ticket_purchase_number_once.

ALTER TABLE public.ticket_draws
  ADD COLUMN ticket_limit integer NOT NULL DEFAULT 5000;

ALTER TABLE public.ticket_draws
  ADD CONSTRAINT ticket_draws_ticket_limit_check
  CHECK (ticket_limit BETWEEN 1 AND 1000000);

-- Existing sold count is below the default limit in the audited draws (maximum observed: 3).
CREATE TABLE public.ticket_draw_limit_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  draw_id uuid NOT NULL REFERENCES public.ticket_draws(id) ON DELETE CASCADE,
  old_limit integer NOT NULL,
  new_limit integer NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_draw_limit_history_old_check CHECK (old_limit BETWEEN 1 AND 1000000),
  CONSTRAINT ticket_draw_limit_history_new_check CHECK (new_limit BETWEEN 1 AND 1000000)
);

ALTER TABLE public.ticket_draw_limit_history ENABLE ROW LEVEL SECURITY;

-- A transaction-scoped advisory lock serializes all purchase inserts for one draw.
-- The count is ticket purchases, not selected-number rows.
CREATE OR REPLACE FUNCTION public.ticket_draw_enforce_purchase_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_limit integer;
  v_sold bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.draw_id::text, 0));

  SELECT d.ticket_limit INTO v_limit
  FROM public.ticket_draws AS d
  WHERE d.id = NEW.draw_id;

  IF v_limit IS NULL THEN
    RAISE EXCEPTION 'ticket_draw_not_found';
  END IF;

  SELECT count(*) INTO v_sold
  FROM public.ticket_purchases AS p
  WHERE p.draw_id = NEW.draw_id;

  IF v_sold >= v_limit THEN
    RAISE EXCEPTION 'ticket_draw_limit_reached';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER ticket_draw_purchase_limit_guard
BEFORE INSERT ON public.ticket_purchases
FOR EACH ROW
EXECUTE FUNCTION public.ticket_draw_enforce_purchase_limit();

-- Admin-only RPC. Edge Function verifies the signed-in user's admin role
-- and passes that authenticated UUID; the RPC independently verifies it in auth.users.
CREATE OR REPLACE FUNCTION public.currency_admin_set_draw_ticket_limit_v1(
  p_actor_user_id uuid,
  p_draw_id uuid,
  p_ticket_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_old_limit integer;
  v_sold bigint;
BEGIN
  IF p_actor_user_id IS NULL OR p_draw_id IS NULL
     OR p_ticket_limit IS NULL OR p_ticket_limit NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'invalid_ticket_limit_request';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.users AS u
    WHERE u.id = p_actor_user_id
      AND u.raw_app_meta_data ->> 'role' = 'admin'
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  -- Lock the draw row before the advisory lock. Purchases already hold
  -- FOR SHARE on this row before their insert trigger takes the advisory lock;
  -- this ordering avoids an admin-update/purchase deadlock.
  SELECT d.ticket_limit INTO v_old_limit
  FROM public.ticket_draws AS d
  WHERE d.id = p_draw_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'ticket_draw_not_found'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_draw_id::text, 0));

  SELECT count(*) INTO v_sold
  FROM public.ticket_purchases AS p
  WHERE p.draw_id = p_draw_id;

  IF p_ticket_limit < v_sold THEN
    RAISE EXCEPTION 'ticket_limit_below_sold_count';
  END IF;

  UPDATE public.ticket_draws
  SET ticket_limit = p_ticket_limit, updated_at = now()
  WHERE id = p_draw_id;

  IF p_ticket_limit <> v_old_limit THEN
    INSERT INTO public.ticket_draw_limit_history(draw_id, old_limit, new_limit, changed_by)
    VALUES (p_draw_id, v_old_limit, p_ticket_limit, p_actor_user_id);
  END IF;

  RETURN jsonb_build_object(
    'draw_id', p_draw_id,
    'old_limit', v_old_limit,
    'ticket_limit', p_ticket_limit,
    'tickets_sold', v_sold,
    'tickets_remaining', greatest(p_ticket_limit - v_sold, 0)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.currency_admin_set_draw_ticket_limit_v1(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.currency_admin_set_draw_ticket_limit_v1(uuid, uuid, integer) TO service_role;

-- Allow a repeated number on different purchases in the same draw.
-- Keep ticket_purchase_number_once so a single ticket cannot repeat a number.
ALTER TABLE public.ticket_purchase_numbers
  DROP CONSTRAINT ticket_purchase_draw_number_unique;

-- Admin/manual ticket registry also previously enforced one occurrence per draw.
-- Keep ticket_registry_purchase_number_id_key and ticket_code uniqueness.
ALTER TABLE public.ticket_registry
  DROP CONSTRAINT ticket_registry_draw_number_unique;

COMMENT ON COLUMN public.ticket_draws.ticket_limit IS
  'Maximum number of ticket purchases allowed for this draw; default 5000.';

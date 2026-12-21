-- M1-T05: atomic credits with trial-expiry check inside reserve_credits,
-- and a fixed search_path on all public functions.
-- Source of truth: public.subscriptions.credits_balance.

CREATE OR REPLACE FUNCTION public.reserve_credits(
  p_tenant_id UUID,
  p_amount INTEGER,
  p_action TEXT,
  p_reservation_id TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (success BOOLEAN, new_balance INTEGER, reservation_id TEXT, error TEXT) AS $$
DECLARE
  v_current_balance INTEGER;
  v_status TEXT;
  v_trial_ends TIMESTAMPTZ;
  v_new_balance INTEGER;
  v_existing_reservation TEXT;
BEGIN
  -- Idempotency: same reservation id => no second deduction
  SELECT cr.id INTO v_existing_reservation
  FROM public.credit_reservations cr
  WHERE cr.id = p_reservation_id;

  IF v_existing_reservation IS NOT NULL THEN
    SELECT s.credits_balance INTO v_current_balance
    FROM public.subscriptions s WHERE s.tenant_id = p_tenant_id;
    RETURN QUERY SELECT TRUE, COALESCE(v_current_balance, 0), p_reservation_id, NULL::TEXT;
    RETURN;
  END IF;

  -- Row lock serializes concurrent reservations for the same tenant
  SELECT s.credits_balance, s.status, s.trial_ends_at
    INTO v_current_balance, v_status, v_trial_ends
  FROM public.subscriptions s
  WHERE s.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND OR v_current_balance IS NULL THEN
    RETURN QUERY SELECT FALSE, 0, p_reservation_id, 'no_subscription'::TEXT;
    RETURN;
  END IF;

  IF v_status = 'trial' AND v_trial_ends IS NOT NULL AND v_trial_ends < NOW() THEN
    RETURN QUERY SELECT FALSE, v_current_balance, p_reservation_id, 'trial_expired'::TEXT;
    RETURN;
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR v_current_balance < p_amount THEN
    RETURN QUERY SELECT FALSE, v_current_balance, p_reservation_id, 'insufficient_credits'::TEXT;
    RETURN;
  END IF;

  v_new_balance := v_current_balance - p_amount;

  UPDATE public.subscriptions
  SET credits_balance = v_new_balance, updated_at = NOW()
  WHERE tenant_id = p_tenant_id;

  INSERT INTO public.credit_reservations (id, tenant_id, amount, action, status, metadata)
  VALUES (p_reservation_id, p_tenant_id, p_amount, p_action, 'held', p_metadata);

  RETURN QUERY SELECT TRUE, v_new_balance, p_reservation_id, NULL::TEXT;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Fixed search_path on the remaining public functions
ALTER FUNCTION public.update_updated_at() SET search_path = public;
ALTER FUNCTION public.commit_credits(TEXT, JSONB) SET search_path = public;
ALTER FUNCTION public.release_credits(TEXT, TEXT) SET search_path = public;
ALTER FUNCTION public.get_current_tenant_id() SET search_path = public;
ALTER FUNCTION public.spend_credits(UUID, INTEGER, TEXT, TEXT, JSONB) SET search_path = public;
ALTER FUNCTION public.grant_credits(UUID, INTEGER, TEXT, JSONB) SET search_path = public;

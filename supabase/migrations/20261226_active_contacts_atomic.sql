-- M2-T03: atomic monthly active-contacts counter + plan limit + 80% warning.
-- Idempotent. Not applied by the agent (Ops tests it on the dev DB).
-- Uses the existing table active_contacts_meter (tenant_id, customer_id, billing_cycle_month,
-- first_seen_at, last_interaction_at, message_count, UNIQUE(tenant_id, customer_id, billing_cycle_month))
-- and subscriptions.max_active_contacts.

CREATE OR REPLACE FUNCTION public.record_active_contact(p_tenant_id UUID, p_customer_id UUID)
RETURNS TABLE (status TEXT, is_new BOOLEAN, active_count INT, max_contacts INT, usage_warning BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_period TEXT := to_char(timezone('UTC', now()), 'YYYY-MM');
  v_max INT;
  v_count INT;
  v_inserted BOOLEAN;
  v_warn BOOLEAN := FALSE;
BEGIN
  -- Row lock on the subscription serializes concurrent callers of the same tenant,
  -- so the limit check and the insert cannot race each other.
  SELECT s.max_active_contacts INTO v_max
  FROM public.subscriptions s
  WHERE s.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'no_subscription'::TEXT, FALSE, 0, 0, FALSE;
    RETURN;
  END IF;

  SELECT count(*)::INT INTO v_count
  FROM public.active_contacts_meter m
  WHERE m.tenant_id = p_tenant_id AND m.billing_cycle_month = v_period;

  -- Existing contact this month: always allowed, just bump the counters.
  UPDATE public.active_contacts_meter m
  SET message_count = COALESCE(m.message_count, 0) + 1, last_interaction_at = now()
  WHERE m.tenant_id = p_tenant_id AND m.customer_id = p_customer_id AND m.billing_cycle_month = v_period;

  IF FOUND THEN
    RETURN QUERY SELECT 'ok'::TEXT, FALSE, v_count, COALESCE(v_max, 0),
      (COALESCE(v_max, 0) > 0 AND v_count * 5 >= v_max * 4);
    RETURN;
  END IF;

  -- New contact: block when the plan limit is already reached.
  IF v_max IS NOT NULL AND v_count >= v_max THEN
    RETURN QUERY SELECT 'limit_reached'::TEXT, FALSE, v_count, v_max, TRUE;
    RETURN;
  END IF;

  INSERT INTO public.active_contacts_meter (tenant_id, customer_id, billing_cycle_month)
  VALUES (p_tenant_id, p_customer_id, v_period)
  ON CONFLICT (tenant_id, customer_id, billing_cycle_month)
  DO UPDATE SET message_count = COALESCE(public.active_contacts_meter.message_count, 0) + 1,
                last_interaction_at = now()
  RETURNING (xmax = 0) INTO v_inserted;

  IF v_inserted THEN
    v_count := v_count + 1;
  END IF;

  IF v_max IS NOT NULL AND v_max > 0 AND v_count * 5 >= v_max * 4 THEN
    v_warn := TRUE;
    -- Once per month per tenant (serialized by the subscription row lock). No PII: ids and numbers only.
    IF NOT EXISTS (
      SELECT 1 FROM public.audit_logs a
      WHERE a.action = 'active_contacts.usage_80'
        AND a.resource_id = p_tenant_id
        AND a.metadata->>'period' = v_period
    ) THEN
      INSERT INTO public.audit_logs (actor_role, action, resource_type, resource_id, metadata)
      VALUES ('system', 'active_contacts.usage_80', 'tenant', p_tenant_id,
              jsonb_build_object('period', v_period, 'active_count', v_count, 'max_contacts', v_max));
    END IF;
  END IF;

  RETURN QUERY SELECT 'ok'::TEXT, COALESCE(v_inserted, FALSE), v_count, COALESCE(v_max, 0), v_warn;
END;
$$;

REVOKE ALL ON FUNCTION public.record_active_contact(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_active_contact(UUID, UUID) TO service_role;

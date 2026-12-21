-- M2-T05: platform owner applies a MANUAL (InstaPay) payment: credits and/or plan period.
-- Idempotent on p_idempotency_key (credit_ledger.idempotency_key unique index from 20261124).
-- File only: not applied anywhere. Ops tests it on dev (call twice with the same key).

CREATE OR REPLACE FUNCTION public.admin_grant_credits(
  p_tenant_id UUID,
  p_amount INTEGER,
  p_note TEXT,
  p_actor UUID,
  p_idempotency_key TEXT,
  p_extend_days INTEGER DEFAULT NULL,
  p_plan TEXT DEFAULT NULL,
  p_status TEXT DEFAULT NULL
)
RETURNS TABLE (applied BOOLEAN, credits_balance INTEGER, current_period_end TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_sub RECORD;
  v_new_balance INTEGER;
  v_new_end TIMESTAMPTZ;
  v_rows INTEGER;
BEGIN
  IF p_tenant_id IS NULL OR p_actor IS NULL THEN
    RAISE EXCEPTION 'tenant and actor are required';
  END IF;
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'idempotency key is required';
  END IF;
  IF p_amount IS NULL OR p_amount < 0 OR p_amount > 1000000 THEN
    RAISE EXCEPTION 'amount out of range';
  END IF;
  IF p_extend_days IS NOT NULL AND (p_extend_days < 1 OR p_extend_days > 366) THEN
    RAISE EXCEPTION 'extend_days out of range';
  END IF;
  IF p_plan IS NOT NULL AND p_plan NOT IN ('trial', 'starter', 'growth', 'enterprise') THEN
    RAISE EXCEPTION 'invalid plan';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('active', 'past_due', 'cancelled', 'expired', 'trial') THEN
    RAISE EXCEPTION 'invalid status';
  END IF;
  IF p_amount = 0 AND p_extend_days IS NULL AND p_plan IS NULL AND p_status IS NULL THEN
    RAISE EXCEPTION 'nothing to apply';
  END IF;

  -- Row lock serializes concurrent grants for the same tenant.
  SELECT s.* INTO v_sub FROM public.subscriptions s WHERE s.tenant_id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no subscription for tenant';
  END IF;

  v_new_balance := coalesce(v_sub.credits_balance, 0) + p_amount;

  INSERT INTO public.credit_ledger (tenant_id, amount, balance_after, action, reference_id, idempotency_key, metadata)
  VALUES (
    p_tenant_id, p_amount, v_new_balance, 'manual_topup', 'admin:' || p_actor::text,
    'admin_grant:' || btrim(p_idempotency_key),
    jsonb_build_object('note', left(coalesce(p_note, ''), 200), 'actor', p_actor)
  )
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 0 THEN
    -- Same key already applied: change nothing, report current state.
    RETURN QUERY SELECT FALSE, coalesce(v_sub.credits_balance, 0), v_sub.current_period_end;
    RETURN;
  END IF;

  IF p_extend_days IS NOT NULL THEN
    v_new_end := greatest(coalesce(v_sub.current_period_end, NOW()), NOW()) + make_interval(days => p_extend_days);
  ELSE
    v_new_end := v_sub.current_period_end;
  END IF;

  UPDATE public.subscriptions s
  SET credits_balance = v_new_balance,
      current_period_end = v_new_end,
      plan = coalesce(p_plan, s.plan),
      status = coalesce(p_status, CASE WHEN p_extend_days IS NOT NULL AND s.status IN ('expired', 'past_due') THEN 'active' ELSE s.status END),
      updated_at = NOW()
  WHERE s.tenant_id = p_tenant_id;

  -- Ids and numbers only; the free-text note stays in the ledger metadata.
  INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
  VALUES (
    p_actor, 'platform_owner', 'admin.grant_credits', 'tenant', p_tenant_id,
    jsonb_build_object('amount', p_amount, 'extend_days', p_extend_days, 'plan', p_plan, 'status', p_status,
                       'idempotency_key', btrim(p_idempotency_key))
  );

  RETURN QUERY SELECT TRUE, v_new_balance, v_new_end;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_grant_credits(UUID, INTEGER, TEXT, UUID, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_credits(UUID, INTEGER, TEXT, UUID, TEXT, INTEGER, TEXT, TEXT) TO service_role;

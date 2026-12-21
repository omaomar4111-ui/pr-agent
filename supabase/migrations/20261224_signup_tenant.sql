-- M2-T01: merchant signup creates tenant + owner membership + trial subscription atomically.
-- Idempotent per user: a second call for the same user returns the existing tenant.
-- File only: not applied anywhere. Ops tests it on dev.

-- Single transaction: a plpgsql function body is one statement, so any failure rolls back all rows.
CREATE OR REPLACE FUNCTION public.create_tenant_for_user(p_user_id UUID, p_name TEXT, p_email TEXT DEFAULT NULL)
RETURNS TABLE (tenant_id UUID, created BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_tenant_id UUID;
  v_created BOOLEAN := FALSE;
  v_email TEXT;
  v_name TEXT;
  c_trial_credits CONSTANT INTEGER := 500;
  c_trial_contacts CONSTANT INTEGER := 100;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  -- Serialize concurrent signups for the same user.
  PERFORM pg_advisory_xact_lock(hashtextextended('create_tenant_for_user:' || p_user_id::text, 0));

  v_email := lower(coalesce(nullif(btrim(p_email), ''), (SELECT u.email FROM auth.users u WHERE u.id = p_user_id), p_user_id::text || '@unknown.invalid'));
  v_name := coalesce(nullif(btrim(p_name), ''), split_part(v_email, '@', 1));

  SELECT t.id INTO v_tenant_id
  FROM public.tenants t
  WHERE t.owner_user_id = p_user_id
  ORDER BY t.created_at ASC
  LIMIT 1;

  IF v_tenant_id IS NULL THEN
    INSERT INTO public.tenants (name, slug, owner_user_id, plan)
    VALUES (v_name, 'm-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), p_user_id, 'trial')
    RETURNING id INTO v_tenant_id;
    v_created := TRUE;
  END IF;

  -- Self-heal partial legacy state: the rest is created only if missing.
  INSERT INTO public.team_members (tenant_id, user_id, email, role, status)
  VALUES (v_tenant_id, p_user_id, v_email, 'owner', 'active')
  ON CONFLICT (tenant_id, email) DO NOTHING;

  INSERT INTO public.subscriptions (
    tenant_id, plan, status, trial_ends_at, current_period_end,
    credits_balance, monthly_credit_allowance, max_active_contacts
  )
  VALUES (
    v_tenant_id, 'trial', 'trial', NOW() + INTERVAL '3 days', NOW() + INTERVAL '3 days',
    c_trial_credits, 0, c_trial_contacts
  )
  ON CONFLICT (tenant_id) DO NOTHING;

  IF v_created THEN
    INSERT INTO public.credit_ledger (tenant_id, amount, balance_after, action, reference_id, idempotency_key, metadata)
    VALUES (v_tenant_id, c_trial_credits, c_trial_credits, 'trial_grant', 'signup', 'trial_grant:' || v_tenant_id::text, '{}'::jsonb)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN QUERY SELECT v_tenant_id, v_created;
END;
$$;

-- Lookup used by the signup helper to find an existing auth user by email.
CREATE OR REPLACE FUNCTION public.auth_user_id_by_email(p_email TEXT)
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.id FROM auth.users u WHERE lower(u.email) = lower(btrim(p_email)) LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.create_tenant_for_user(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_tenant_for_user(UUID, TEXT, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.auth_user_id_by_email(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_id_by_email(TEXT) TO service_role;

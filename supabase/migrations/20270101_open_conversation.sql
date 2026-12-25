-- One open conversation per customer even when two first messages arrive together.
-- Idempotent. Adds a function only; no table or row is changed.
CREATE OR REPLACE FUNCTION open_conversation(p_tenant_id UUID, p_customer_id UUID, p_channel TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID;
BEGIN
  -- Row lock on the customer: the second caller waits, then finds the first one's conversation.
  PERFORM 1 FROM customers WHERE id = p_customer_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'customer not found';
  END IF;

  SELECT id INTO v_id FROM conversations
   WHERE tenant_id = p_tenant_id AND customer_id = p_customer_id AND status = 'open'
   ORDER BY created_at DESC LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO conversations (tenant_id, customer_id, channel, status)
    VALUES (p_tenant_id, p_customer_id, p_channel, 'open')
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION open_conversation(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION open_conversation(UUID, UUID, TEXT) TO service_role;

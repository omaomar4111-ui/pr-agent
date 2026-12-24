-- Manual staff reply: queue a human-written message through the outbox. No AI credits are involved
-- (drain only commits/releases reservations for 'reply:' keys). Idempotent file; not applied anywhere.
-- sender_type='system' + direction='outbound' marks a message written by staff (AI replies are 'agent').
CREATE OR REPLACE FUNCTION enqueue_manual_reply(
  p_tenant_id UUID,
  p_conversation_id UUID,
  p_content TEXT,
  p_client_id TEXT
) RETURNS TABLE (message_id UUID, result TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key TEXT := 'manual:' || p_conversation_id::text || ':' || p_client_id;
  v_msg UUID;
  v_conn UUID;
  v_to TEXT;
  v_opted_out BOOLEAN;
BEGIN
  SELECT cu.platform_id, cu.opted_out INTO v_to, v_opted_out
    FROM conversations c
    JOIN customers cu ON cu.id = c.customer_id
   WHERE c.id = p_conversation_id AND c.tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT NULL::UUID, 'not_found'::TEXT;
    RETURN;
  END IF;

  -- Serialise double submits of the same client message.
  PERFORM pg_advisory_xact_lock(hashtext(v_key));
  SELECT o.message_id INTO v_msg FROM outbox o WHERE o.idempotency_key = v_key;
  IF FOUND THEN
    RETURN QUERY SELECT v_msg, 'duplicate'::TEXT;
    RETURN;
  END IF;

  IF v_opted_out THEN
    RETURN QUERY SELECT NULL::UUID, 'opted_out'::TEXT;
    RETURN;
  END IF;

  -- The connection the customer last used in this conversation.
  SELECT cc.id INTO v_conn
    FROM messages m
    JOIN channel_connections cc ON cc.id = m.connection_id
   WHERE m.conversation_id = p_conversation_id AND cc.tenant_id = p_tenant_id AND cc.status <> 'disconnected'
   ORDER BY m.created_at DESC
   LIMIT 1;
  IF v_conn IS NULL THEN
    RETURN QUERY SELECT NULL::UUID, 'no_channel'::TEXT;
    RETURN;
  END IF;

  INSERT INTO messages (conversation_id, connection_id, sender_type, kind, content, direction, status)
  VALUES (p_conversation_id, v_conn, 'system', 'text', p_content, 'outbound', 'queued')
  RETURNING id INTO v_msg;

  INSERT INTO outbox (tenant_id, connection_id, conversation_id, message_id, payload, idempotency_key)
  VALUES (p_tenant_id, v_conn, p_conversation_id, v_msg,
          jsonb_build_object('to', v_to, 'text', p_content, 'kind', 'manual'), v_key);

  -- A human stepped in: the AI stays quiet until staff resume it from the inbox.
  UPDATE conversations SET last_message_at = now(), ai_enabled = FALSE, needs_human = TRUE WHERE id = p_conversation_id;

  RETURN QUERY SELECT v_msg, 'queued'::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION enqueue_manual_reply(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION enqueue_manual_reply(UUID, UUID, TEXT, TEXT) TO service_role;

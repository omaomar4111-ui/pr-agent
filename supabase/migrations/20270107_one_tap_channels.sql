-- TikTok next to the other channels. Additive and idempotent.
ALTER TABLE channel_connections DROP CONSTRAINT IF EXISTS channel_connections_provider_check;
ALTER TABLE channel_connections ADD CONSTRAINT channel_connections_provider_check
  CHECK (provider IN ('cloud_api', 'evolution', 'web', 'messenger', 'instagram', 'tiktok'));
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_platform_check;
ALTER TABLE customers ADD CONSTRAINT customers_platform_check
  CHECK (platform IN ('instagram', 'whatsapp', 'facebook', 'web', 'tiktok'));

-- WhatsApp numbers also carry the owner's private chats. 'known' people are only marked here (no name, no text).
ALTER TABLE customers ADD COLUMN IF NOT EXISTS contact_kind TEXT CHECK (contact_kind IN ('new', 'known'));
ALTER TABLE channel_connections ADD COLUMN IF NOT EXISTS reply_all BOOLEAN NOT NULL DEFAULT FALSE;

-- As before, but a conversation that staff took over while the assistant was thinking gets no reply.
CREATE OR REPLACE FUNCTION enqueue_reply(
  p_tenant_id UUID,
  p_conversation_id UUID,
  p_trigger_message_id UUID,
  p_content TEXT,
  p_kind TEXT
) RETURNS TABLE (message_id UUID, created BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_msg UUID;
  v_conn UUID;
  v_to TEXT;
  v_ai BOOLEAN;
BEGIN
  IF p_kind NOT IN ('reply', 'handoff') THEN
    RAISE EXCEPTION 'invalid kind';
  END IF;

  SELECT m.connection_id, cu.platform_id, c.ai_enabled INTO v_conn, v_to, v_ai
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    JOIN customers cu ON cu.id = c.customer_id
   WHERE m.id = p_trigger_message_id AND c.id = p_conversation_id AND c.tenant_id = p_tenant_id
     FOR UPDATE OF c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'trigger message not found for tenant';
  END IF;
  IF v_ai = FALSE THEN
    RETURN QUERY SELECT NULL::UUID, FALSE;
    RETURN;
  END IF;

  INSERT INTO messages (conversation_id, connection_id, sender_type, kind, content, direction, status, reply_to_message_id, reply_kind)
  VALUES (p_conversation_id, v_conn, 'agent', 'text', p_content, 'outbound', 'queued', p_trigger_message_id, p_kind)
  ON CONFLICT (reply_to_message_id, reply_kind) DO NOTHING
  RETURNING id INTO v_msg;

  IF v_msg IS NULL THEN
    RETURN QUERY SELECT NULL::UUID, FALSE;
    RETURN;
  END IF;

  INSERT INTO outbox (tenant_id, connection_id, conversation_id, message_id, payload, idempotency_key)
  VALUES (p_tenant_id, v_conn, p_conversation_id, v_msg,
          jsonb_build_object('to', v_to, 'text', p_content, 'kind', p_kind),
          p_kind || ':' || p_trigger_message_id::text);

  IF p_kind = 'handoff' THEN
    UPDATE conversations SET needs_human = TRUE WHERE id = p_conversation_id;
  END IF;

  RETURN QUERY SELECT v_msg, TRUE;
END;
$$;
REVOKE ALL ON FUNCTION enqueue_reply(UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION enqueue_reply(UUID, UUID, UUID, TEXT, TEXT) TO service_role;

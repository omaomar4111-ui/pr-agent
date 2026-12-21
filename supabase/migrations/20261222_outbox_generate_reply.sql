-- M1-T07: outbox table, claim_outbox_batch, enqueue_reply, opt-out flag. Idempotent; file only, NOT applied anywhere.

ALTER TABLE customers ADD COLUMN IF NOT EXISTS opted_out BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS ai_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS needs_human BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS direction TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_message_id UUID REFERENCES messages(id) ON DELETE SET NULL;
-- One automated outbound message per (trigger, kind) at most.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_kind TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_reply_trigger_kind
  ON messages (reply_to_message_id, reply_kind);

CREATE TABLE IF NOT EXISTS outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  connection_id UUID REFERENCES channel_connections(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  message_id UUID REFERENCES messages(id) ON DELETE CASCADE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'retry', 'dead')),
  attempts INT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  idempotency_key TEXT NOT NULL UNIQUE,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_outbox_due ON outbox (status, next_attempt_at);
ALTER TABLE outbox ENABLE ROW LEVEL SECURITY;

-- Claims due rows for one worker; concurrent workers never get the same row.
CREATE OR REPLACE FUNCTION claim_outbox_batch(p_limit INT)
RETURNS SETOF outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT o.id FROM outbox o
    WHERE o.status IN ('pending', 'retry') AND o.next_attempt_at <= now()
    ORDER BY o.next_attempt_at
    LIMIT GREATEST(p_limit, 0)
    FOR UPDATE SKIP LOCKED
  )
  UPDATE outbox o
     SET status = 'sending', attempts = o.attempts + 1, updated_at = now()
    FROM due WHERE o.id = due.id
  RETURNING o.*;
END;
$$;

-- Atomically inserts the outbound message and its outbox row (one transaction = one function call).
-- p_kind: 'reply' or 'handoff'. Returns created=false when this trigger already has that kind.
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
BEGIN
  IF p_kind NOT IN ('reply', 'handoff') THEN
    RAISE EXCEPTION 'invalid kind';
  END IF;

  SELECT m.connection_id, cu.platform_id INTO v_conn, v_to
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    JOIN customers cu ON cu.id = c.customer_id
   WHERE m.id = p_trigger_message_id AND c.id = p_conversation_id AND c.tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'trigger message not found for tenant';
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

REVOKE ALL ON FUNCTION claim_outbox_batch(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION claim_outbox_batch(INT) TO service_role;
REVOKE ALL ON FUNCTION enqueue_reply(UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION enqueue_reply(UUID, UUID, UUID, TEXT, TEXT) TO service_role;

-- No customer message is left without an answer. Idempotent; file only.

ALTER TABLE messages ADD COLUMN IF NOT EXISTS answer_tried_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_messages_unanswered ON messages (created_at)
  WHERE sender_type = 'customer' AND answer_tried_at IS NULL AND content <> '';

-- Claims, once each, customer messages that are still the last word of their conversation.
CREATE OR REPLACE FUNCTION claim_unanswered(p_limit INT)
RETURNS TABLE (message_id UUID, conversation_id UUID, tenant_id UUID)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH due AS (
    SELECT m.id, m.conversation_id, c.tenant_id
      FROM messages m
      JOIN conversations c ON c.id = m.conversation_id
      JOIN customers cu ON cu.id = c.customer_id
     WHERE m.sender_type = 'customer'
       AND m.answer_tried_at IS NULL
       AND m.content <> ''
       AND m.created_at BETWEEN now() - interval '30 minutes' AND now() - interval '90 seconds'
       AND c.status = 'open'
       AND c.ai_enabled = TRUE
       AND cu.opted_out = FALSE
       AND NOT EXISTS (
         SELECT 1 FROM messages l
          WHERE l.conversation_id = m.conversation_id AND (l.created_at, l.id) > (m.created_at, m.id)
       )
       AND NOT EXISTS (SELECT 1 FROM messages r WHERE r.reply_to_message_id = m.id)
     ORDER BY m.created_at
     LIMIT GREATEST(p_limit, 0)
     FOR UPDATE OF m SKIP LOCKED
  )
  UPDATE messages x
     SET answer_tried_at = now()
    FROM due WHERE x.id = due.id
  RETURNING due.id, due.conversation_id, due.tenant_id;
$$;

-- Claims due rows for one worker; concurrent workers never get the same row.
-- A row left in 'sending' for 5 minutes belongs to a worker that died, so it is taken back.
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
    WHERE (o.status IN ('pending', 'retry') AND o.next_attempt_at <= now())
       OR (o.status = 'sending' AND o.updated_at < now() - interval '5 minutes')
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

REVOKE ALL ON FUNCTION claim_unanswered(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION claim_unanswered(INT) TO service_role;
REVOKE ALL ON FUNCTION claim_outbox_batch(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION claim_outbox_batch(INT) TO service_role;

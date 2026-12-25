-- Smart catalogue, team invites and reply reviews. Additive and idempotent; no existing row is changed.

-- What the merchant answered about a product or service (kind, price unit, answers).
ALTER TABLE products ADD COLUMN IF NOT EXISTS details JSONB NOT NULL DEFAULT '{}'::jsonb;

-- AI suggestions, asked once per trade or service and then reused. Holds AI output only.
CREATE TABLE IF NOT EXISTS catalog_ai_cache (
  kind       TEXT NOT NULL CHECK (kind IN ('trade', 'names', 'questions')),
  key        TEXT NOT NULL,
  value      JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, key)
);
ALTER TABLE catalog_ai_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON catalog_ai_cache FROM anon, authenticated;

-- 'reviewer' checks the quality of replies and cannot send.
ALTER TABLE team_members DROP CONSTRAINT IF EXISTS team_members_role_check;
ALTER TABLE team_members ADD CONSTRAINT team_members_role_check CHECK (role IN ('owner', 'admin', 'agent', 'reviewer', 'viewer'));

-- Someone who has no shop of their own joins the shop that invited them. Returns that shop, or null.
-- A person who owns a shop is never moved into another one by an invite.
CREATE OR REPLACE FUNCTION public.join_invited_team(p_user_id UUID, p_email TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM tenants t WHERE t.owner_user_id = p_user_id) THEN
    RETURN NULL;
  END IF;
  SELECT m.tenant_id INTO v_tenant FROM team_members m
   WHERE m.user_id = p_user_id AND m.status = 'active' ORDER BY m.created_at LIMIT 1;
  IF v_tenant IS NOT NULL THEN
    RETURN v_tenant;
  END IF;
  UPDATE team_members m SET user_id = p_user_id, status = 'active'
   WHERE m.id = (SELECT i.id FROM team_members i WHERE i.email = lower(btrim(p_email)) AND i.status = 'pending' AND i.user_id IS NULL
                  ORDER BY i.created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
  RETURNING m.tenant_id INTO v_tenant;
  RETURN v_tenant;
END;
$$;
REVOKE ALL ON FUNCTION public.join_invited_team(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_invited_team(UUID, TEXT) TO service_role;

-- One verdict per assistant reply. A correction teaches the assistant.
CREATE TABLE IF NOT EXISTS reply_reviews (
  message_id  UUID PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  verdict     TEXT NOT NULL CHECK (verdict IN ('good', 'bad')),
  question    TEXT NOT NULL DEFAULT '' CHECK (char_length(question) <= 500),
  correction  TEXT NOT NULL DEFAULT '' CHECK (char_length(correction) <= 1000),
  reviewed_by UUID,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reply_reviews_tenant ON reply_reviews (tenant_id, updated_at DESC);
ALTER TABLE reply_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON reply_reviews FROM anon, authenticated;

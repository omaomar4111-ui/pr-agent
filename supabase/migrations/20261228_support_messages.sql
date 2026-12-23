-- M4-T03b: merchant support messages from the public help form. Idempotent. Not applied by the agent.
CREATE TABLE IF NOT EXISTS public.support_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NULL REFERENCES public.tenants(id) ON DELETE SET NULL,
  name       TEXT,
  contact    TEXT,
  message    TEXT NOT NULL CHECK (char_length(message) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_messages_created_at_idx ON public.support_messages (created_at DESC);

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: anon/authenticated can neither read nor write. Inserts happen only through
-- /api/support (service role bypasses RLS); the owner panel reads with the service role.

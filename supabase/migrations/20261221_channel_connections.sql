-- Channel connections: one row per connected WhatsApp number/instance.
-- Credentials are stored only encrypted (AES-256-GCM, app-side).
CREATE TABLE IF NOT EXISTS channel_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('cloud_api', 'evolution')),
  external_id TEXT NOT NULL,
  credentials_enc TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'disconnected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, external_id)
);

CREATE INDEX IF NOT EXISTS idx_channel_connections_tenant ON channel_connections(tenant_id);

-- RLS on, no policies: only the service role (server) can read/write.
ALTER TABLE channel_connections ENABLE ROW LEVEL SECURITY;

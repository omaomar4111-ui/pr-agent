-- M1-T04: inbound pipeline columns and uniqueness. Idempotent; not applied anywhere by the agent.
-- Note: customers already has UNIQUE(tenant_id, platform, platform_id) from the init schema;
-- the index below is a safety net for databases that lost it.
CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_tenant_platform_pid
  ON customers (tenant_id, platform, platform_id);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS connection_id UUID REFERENCES channel_connections(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS provider_message_id TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'text';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_ref TEXT;

-- NULLs are distinct in Postgres, so legacy rows without provider ids do not collide.
CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_connection_provider_msg
  ON messages (connection_id, provider_message_id);

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS needs_human BOOLEAN NOT NULL DEFAULT FALSE;

-- Messenger and Instagram next to WhatsApp, each connected through a Meta app. Additive and idempotent.
ALTER TABLE channel_connections DROP CONSTRAINT IF EXISTS channel_connections_provider_check;
ALTER TABLE channel_connections ADD CONSTRAINT channel_connections_provider_check
  CHECK (provider IN ('cloud_api', 'evolution', 'web', 'messenger', 'instagram'));
-- The Meta app whose webhook may deliver for this connection, and the name shown to the merchant.
ALTER TABLE channel_connections ADD COLUMN IF NOT EXISTS app_id TEXT;
ALTER TABLE channel_connections ADD COLUMN IF NOT EXISTS label TEXT;
CREATE INDEX IF NOT EXISTS idx_channel_connections_app ON channel_connections (app_id) WHERE app_id IS NOT NULL;

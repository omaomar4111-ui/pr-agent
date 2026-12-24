-- Web chat link channel: allow provider 'web' in channel_connections. Idempotent; file only, NOT applied anywhere.
-- customers.platform already accepts 'web' (init schema).
ALTER TABLE public.channel_connections DROP CONSTRAINT IF EXISTS channel_connections_provider_check;
ALTER TABLE public.channel_connections
  ADD CONSTRAINT channel_connections_provider_check CHECK (provider IN ('cloud_api', 'evolution', 'web'));

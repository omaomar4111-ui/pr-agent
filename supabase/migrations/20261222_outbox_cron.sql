-- M1-T08: pg_cron + pg_net safety net that calls the outbox cron route every minute.
-- Idempotent. File only, NOT applied anywhere. Contains NO secret and NO URL:
-- both are read from Supabase Vault at run time. Before use, create two Vault secrets
-- (Dashboard > Vault, or vault.create_secret) named exactly:  app_url  and  cron_secret.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'outbox-drain') THEN
    PERFORM cron.unschedule('outbox-drain');
  END IF;
END
$$;

SELECT cron.schedule(
  'outbox-drain',
  '* * * * *',
  $cron$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'app_url') || '/api/cron/outbox',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $cron$
);

-- M3-T01: error tracking + heartbeat. File only, NOT applied anywhere. Contains NO secret and NO URL.
CREATE TABLE IF NOT EXISTS public.app_errors (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  kind       text NOT NULL,
  route      text,
  message    text NOT NULL CHECK (char_length(message) <= 500),
  tenant_id  uuid,
  meta       jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS app_errors_created_idx ON public.app_errors (created_at DESC);

-- RLS on, no policies: only service_role (bypasses RLS) can read or write.
ALTER TABLE public.app_errors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_errors FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.app_heartbeat (
  id      int PRIMARY KEY CHECK (id = 1),
  beat_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_heartbeat ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_heartbeat FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_heartbeat_beat() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.app_heartbeat (id, beat_at) VALUES (1, now())
  ON CONFLICT (id) DO UPDATE SET beat_at = excluded.beat_at;
  DELETE FROM public.app_errors WHERE created_at < now() - interval '30 days';
$$;
REVOKE ALL ON FUNCTION public.app_heartbeat_beat() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_heartbeat_beat() TO service_role;

-- Same data the report route returns, for use from SQL.
CREATE OR REPLACE FUNCTION public.app_error_report_24h() RETURNS TABLE (kind text, n bigint)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT kind, count(*) FROM public.app_errors WHERE created_at >= now() - interval '24 hours' GROUP BY kind ORDER BY 2 DESC;
$$;
REVOKE ALL ON FUNCTION public.app_error_report_24h() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_error_report_24h() TO service_role;

-- Schedules are guarded: only if pg_cron is available. The daily report call additionally needs the two
-- Vault secrets (app_url, cron_secret) used by the outbox cron migration; it is skipped when they are missing.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'app-heartbeat') THEN PERFORM cron.unschedule('app-heartbeat'); END IF;
    PERFORM cron.schedule('app-heartbeat', '*/5 * * * *', 'SELECT public.app_heartbeat_beat();');

    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net')
       AND to_regclass('vault.decrypted_secrets') IS NOT NULL
       AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'app_url')
       AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
      CREATE EXTENSION IF NOT EXISTS pg_net;
      IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'error-report-daily') THEN PERFORM cron.unschedule('error-report-daily'); END IF;
      PERFORM cron.schedule('error-report-daily', '0 6 * * *', $cron$
        SELECT net.http_post(
          url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'app_url') || '/api/cron/error-report',
          headers := jsonb_build_object('Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
          body := '{}'::jsonb, timeout_milliseconds := 10000);
      $cron$);
    END IF;
  END IF;
END
$$;

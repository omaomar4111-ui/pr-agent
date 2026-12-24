-- One-time login codes and send limits, shared by all server instances. Idempotent.
-- Stores only keyed hashes (no codes, emails or phone numbers).

CREATE TABLE IF NOT EXISTS public.otp_codes (
  identifier_hash TEXT PRIMARY KEY,
  code_hash       TEXT,
  expires_at      TIMESTAMPTZ,
  attempts        INT NOT NULL DEFAULT 0,
  cooldown_until  TIMESTAMPTZ,
  locked_until    TIMESTAMPTZ,
  last_failed_at  TIMESTAMPTZ,
  window_start    TIMESTAMPTZ NOT NULL DEFAULT now(),
  sends           INT NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.otp_codes ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: service role only.
REVOKE ALL ON TABLE public.otp_codes FROM PUBLIC, anon, authenticated;

-- Stores a new code unless the send limit for the window is reached. Returns 'ok' or 'throttled'.
CREATE OR REPLACE FUNCTION public.otp_issue(
  p_identifier_hash TEXT, p_code_hash TEXT, p_ttl_seconds INT, p_max_sends INT, p_window_seconds INT
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.otp_codes%ROWTYPE;
BEGIN
  IF p_identifier_hash IS NULL OR p_code_hash IS NULL OR p_ttl_seconds < 1 OR p_max_sends < 1 OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'invalid otp arguments';
  END IF;

  DELETE FROM public.otp_codes WHERE updated_at < now() - interval '1 day';
  INSERT INTO public.otp_codes (identifier_hash) VALUES (p_identifier_hash) ON CONFLICT DO NOTHING;
  SELECT * INTO r FROM public.otp_codes WHERE identifier_hash = p_identifier_hash FOR UPDATE;

  IF r.window_start <= now() - make_interval(secs => p_window_seconds) THEN
    r.window_start := now();
    r.sends := 0;
  END IF;
  IF r.sends >= p_max_sends THEN
    RETURN 'throttled';
  END IF;
  -- The failure count carries over to the new code until an hour passes without a failure.
  IF r.last_failed_at IS NULL OR r.last_failed_at <= now() - interval '1 hour' THEN
    r.attempts := 0;
  END IF;

  UPDATE public.otp_codes SET
    code_hash = p_code_hash,
    expires_at = now() + make_interval(secs => p_ttl_seconds),
    attempts = r.attempts,
    window_start = r.window_start,
    sends = r.sends + 1,
    updated_at = now()
  WHERE identifier_hash = p_identifier_hash;
  RETURN 'ok';
END;
$$;

-- Checks a code and consumes it on success; the row lock makes the check and the consume one step.
-- status: ok | not_found | expired | mismatch | cooldown | cooldown_started | locked | lock_started
CREATE OR REPLACE FUNCTION public.otp_consume(p_identifier_hash TEXT, p_code_hash TEXT)
RETURNS TABLE (status TEXT, attempts INT, retry_after_seconds INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.otp_codes%ROWTYPE;
  v_attempts INT;
BEGIN
  SELECT * INTO r FROM public.otp_codes c WHERE c.identifier_hash = p_identifier_hash FOR UPDATE;
  IF NOT FOUND OR r.code_hash IS NULL THEN
    RETURN QUERY SELECT 'not_found'::TEXT, 0, 0;
    RETURN;
  END IF;
  IF r.locked_until > now() THEN
    RETURN QUERY SELECT 'locked'::TEXT, r.attempts, CEIL(EXTRACT(EPOCH FROM (r.locked_until - now())))::INT;
    RETURN;
  END IF;
  IF r.cooldown_until > now() THEN
    RETURN QUERY SELECT 'cooldown'::TEXT, r.attempts, CEIL(EXTRACT(EPOCH FROM (r.cooldown_until - now())))::INT;
    RETURN;
  END IF;
  IF r.expires_at <= now() THEN
    UPDATE public.otp_codes c SET code_hash = NULL, updated_at = now() WHERE c.identifier_hash = p_identifier_hash;
    RETURN QUERY SELECT 'expired'::TEXT, r.attempts, 0;
    RETURN;
  END IF;

  IF r.code_hash = p_code_hash THEN
    UPDATE public.otp_codes c SET
      code_hash = NULL, attempts = 0, cooldown_until = NULL, locked_until = NULL, last_failed_at = NULL, updated_at = now()
    WHERE c.identifier_hash = p_identifier_hash;
    RETURN QUERY SELECT 'ok'::TEXT, 0, 0;
    RETURN;
  END IF;

  v_attempts := r.attempts + 1;
  UPDATE public.otp_codes c SET
    attempts = v_attempts,
    last_failed_at = now(),
    locked_until = CASE WHEN v_attempts >= 5 THEN now() + interval '30 minutes' ELSE c.locked_until END,
    cooldown_until = CASE WHEN v_attempts BETWEEN 3 AND 4 THEN now() + interval '15 minutes' ELSE c.cooldown_until END,
    updated_at = now()
  WHERE c.identifier_hash = p_identifier_hash;

  RETURN QUERY SELECT
    CASE WHEN v_attempts >= 5 THEN 'lock_started' WHEN v_attempts >= 3 THEN 'cooldown_started' ELSE 'mismatch' END,
    v_attempts,
    CASE WHEN v_attempts >= 5 THEN 1800 WHEN v_attempts >= 3 THEN 900 ELSE 0 END;
END;
$$;

REVOKE ALL ON FUNCTION public.otp_issue(TEXT, TEXT, INT, INT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.otp_consume(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.otp_issue(TEXT, TEXT, INT, INT, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.otp_consume(TEXT, TEXT) TO service_role;

-- M3-T02: shared fixed-window rate limiter for public unsigned endpoints.
-- Idempotent. Not applied by the agent (Ops tests it on dev; Omar applies to prod).

CREATE TABLE IF NOT EXISTS public.rate_limits (
  key          TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  hits         INT NOT NULL DEFAULT 0
);
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: only the service role (which bypasses RLS) reaches it, via the function below.

CREATE OR REPLACE FUNCTION public.rate_limit_hit(p_key TEXT, p_window_seconds INT, p_max INT)
RETURNS TABLE (allowed BOOLEAN, remaining INT, retry_after_seconds INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hits  INT;
  v_start TIMESTAMPTZ;
BEGIN
  IF p_key IS NULL OR p_window_seconds < 1 OR p_max < 1 THEN
    RAISE EXCEPTION 'invalid rate limit arguments';
  END IF;

  -- Single atomic upsert: concurrent callers serialize on the row lock; an expired window restarts at 1.
  INSERT INTO public.rate_limits AS r (key, window_start, hits)
  VALUES (p_key, now(), 1)
  ON CONFLICT (key) DO UPDATE
    SET hits = CASE WHEN r.window_start <= now() - make_interval(secs => p_window_seconds)
                    THEN 1 ELSE r.hits + 1 END,
        window_start = CASE WHEN r.window_start <= now() - make_interval(secs => p_window_seconds)
                            THEN now() ELSE r.window_start END
  RETURNING r.hits, r.window_start INTO v_hits, v_start;

  -- Housekeeping only when a fresh window starts.
  IF v_hits = 1 THEN
    DELETE FROM public.rate_limits WHERE window_start < now() - interval '1 day';
  END IF;

  RETURN QUERY SELECT
    v_hits <= p_max,
    GREATEST(p_max - v_hits, 0),
    GREATEST(CEIL(EXTRACT(EPOCH FROM (v_start + make_interval(secs => p_window_seconds) - now())))::INT, 1);
END;
$$;

REVOKE ALL ON FUNCTION public.rate_limit_hit(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(TEXT, INT, INT) TO service_role;

// Public demo chat helpers: fixed demo tenant + simple in-memory per-IP limiter.
export const DEMO_TENANT_ID = 'demo';
export const RATE_LIMIT_MAX = 20;
export const RATE_LIMIT_WINDOW_MS = 60_000;

const hits = new Map<string, { count: number; resetAt: number }>();

export function resetRateLimit(): void {
  hits.clear();
}

export function clientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for');
  return xff?.split(',')[0]?.trim() || 'unknown';
}

/** Returns true if the request is allowed. */
export function checkRateLimit(ip: string, now: number = Date.now()): boolean {
  const entry = hits.get(ip);
  if (!entry || entry.resetAt <= now) {
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    hits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_LIMIT_MAX;
}

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';

/**
 * Shared rate limiter for public, unsigned endpoints.
 *
 * Store: Postgres (`rate_limit_hit` SQL function, atomic upsert) in production so limits hold across
 * serverless instances. The in-memory store is used ONLY when NODE_ENV !== 'production' (dev/test).
 *
 * Failure policy when the store errors (decided per route via `failMode`):
 *  - 'closed' (reject with 503): auth endpoints (OTP). A broken limiter must not open the door to
 *    OTP spam/brute force.
 *  - 'open' (allow): public demo chat and similar low-risk routes. Availability beats strictness there.
 */

export interface HitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  hit(key: string, windowSeconds: number, max: number): Promise<HitResult>;
}

export interface RateLimitOptions {
  /** Route identifier, part of the key (e.g. 'auth.otp.send'). */
  route: string;
  max: number;
  windowSeconds: number;
  failMode: 'open' | 'closed';
  /** Count against this id (e.g. a visitor) instead of the client IP. */
  subject?: string;
  /** Injectable for tests. */
  store?: RateLimitStore;
}

export function createMemoryStore(now: () => number = Date.now): RateLimitStore & { reset(): void } {
  const buckets = new Map<string, { hits: number; resetAt: number }>();
  return {
    reset: () => buckets.clear(),
    async hit(key, windowSeconds, max) {
      const t = now();
      if (buckets.size > 5000) {
        for (const [k, v] of buckets) if (v.resetAt <= t) buckets.delete(k);
      }
      let b = buckets.get(key);
      if (!b || b.resetAt <= t) {
        b = { hits: 0, resetAt: t + windowSeconds * 1000 };
        buckets.set(key, b);
      }
      b.hits += 1;
      return {
        allowed: b.hits <= max,
        remaining: Math.max(max - b.hits, 0),
        retryAfterSeconds: Math.max(Math.ceil((b.resetAt - t) / 1000), 1),
      };
    },
  };
}

export const postgresStore: RateLimitStore = {
  async hit(key, windowSeconds, max) {
    const { data, error } = await supabaseAdmin.rpc('rate_limit_hit', {
      p_key: key,
      p_window_seconds: windowSeconds,
      p_max: max,
    });
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('rate_limit_hit returned no row');
    return {
      allowed: Boolean(row.allowed),
      remaining: Number(row.remaining),
      retryAfterSeconds: Number(row.retry_after_seconds),
    };
  },
};

export const devMemoryStore = createMemoryStore();

function defaultStore(): RateLimitStore {
  return process.env.NODE_ENV === 'production' ? postgresStore : devMemoryStore;
}

/** First x-forwarded-for entry (set by the platform proxy), else x-real-ip, else 'unknown'. */
export function clientIp(headers: Headers): string {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip')?.trim() || 'unknown';
}

export const RATE_LIMIT_MESSAGE_AR = 'عدد المحاولات كتير أوي يا فندم، استنى شوية وجرب تاني.';
const UNAVAILABLE_MESSAGE_AR = 'الخدمة مش متاحة دلوقتي، جرب تاني بعد شوية.';

/** Returns a 429/503 response if the request must be rejected, otherwise null. */
export async function rateLimit(req: Request, opts: RateLimitOptions): Promise<NextResponse | null> {
  const key = `${opts.route}:${opts.subject ?? clientIp(req.headers)}`;
  try {
    const r = await (opts.store ?? defaultStore()).hit(key, opts.windowSeconds, opts.max);
    if (r.allowed) return null;
    return NextResponse.json(
      { error: RATE_LIMIT_MESSAGE_AR },
      { status: 429, headers: { 'Retry-After': String(r.retryAfterSeconds) } },
    );
  } catch (err) {
    console.error('[rateLimit] store failure', opts.route, (err as Error).message);
    if (opts.failMode === 'open') return null;
    return NextResponse.json(
      { error: UNAVAILABLE_MESSAGE_AR },
      { status: 503, headers: { 'Retry-After': '30' } },
    );
  }
}

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createMemoryOtpStore, OTP_MAX_SENDS } from '@/lib/auth/otpStore';
import { PUT, POST } from '@/app/api/auth/otp/route';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ isSupabaseConfigured: () => true, supabaseAdmin: { rpc } }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

const clock = () => {
  let t = 1_000_000;
  return { now: () => t, advance: (min: number) => { t += min * 60_000; } };
};

describe('OTP store rules', () => {
  it('consumes a code once', async () => {
    const s = createMemoryOtpStore();
    await s.issue('a', 'h');
    expect((await s.consume('a', 'h')).status).toBe('ok');
    expect((await s.consume('a', 'h')).status).toBe('not_found');
  });

  it('expires after 10 minutes', async () => {
    const c = clock();
    const s = createMemoryOtpStore(c.now);
    await s.issue('a', 'h');
    c.advance(11);
    expect((await s.consume('a', 'h')).status).toBe('expired');
  });

  it('keeps the attempt count and pause when a new code is requested', async () => {
    const c = clock();
    const s = createMemoryOtpStore(c.now);
    await s.issue('a', 'h');
    expect((await s.consume('a', 'x')).status).toBe('mismatch');
    expect((await s.consume('a', 'x')).status).toBe('mismatch');
    expect((await s.consume('a', 'x')).status).toBe('cooldown_started');
    await s.issue('a', 'h2');
    expect((await s.consume('a', 'h2')).status).toBe('cooldown');
    c.advance(16);
    await s.issue('a', 'h3');
    expect((await s.consume('a', 'x')).status).toBe('cooldown_started');
    c.advance(16);
    await s.issue('a', 'h4');
    expect((await s.consume('a', 'x')).status).toBe('lock_started');
    await s.issue('a', 'h5');
    expect((await s.consume('a', 'h5')).status).toBe('locked');
  });

  it('limits sends per hour', async () => {
    const c = clock();
    const s = createMemoryOtpStore(c.now);
    for (let i = 0; i < OTP_MAX_SENDS; i++) expect(await s.issue('a', 'h')).toBe('ok');
    expect(await s.issue('a', 'h')).toBe('throttled');
    c.advance(61);
    expect(await s.issue('a', 'h')).toBe('ok');
  });
});

describe('OTP route in production', () => {
  afterEach(() => vi.unstubAllEnvs());

  const req = (method: string, body: unknown) =>
    new Request('http://localhost/api/auth/otp', { method, body: JSON.stringify(body) });

  /** The shared request limiter succeeds; the OTP objects are absent. */
  const missingStore = async (fn: string) =>
    fn === 'rate_limit_hit'
      ? { data: [{ allowed: true, remaining: 1, retry_after_seconds: 1 }], error: null }
      : { data: null, error: { message: `function ${fn} does not exist` } };

  it.each([
    ['POST', POST, { email: 'a@example.com' }],
    ['PUT', PUT, { email: 'a@example.com', code: '123456' }],
  ])('%s answers 503 with a clear code when the store is missing', async (method, handler, body) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('OTP_PEPPER_SECRET', 'test-pepper');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockImplementation(missingStore);
    const res = await handler(req(method, body));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('otp_store_unavailable');
    expect(log.mock.calls.flat().join(' ')).toContain('20261230_otp_store.sql');
  });
});

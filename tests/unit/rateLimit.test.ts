import { describe, it, expect, vi } from 'vitest';
import { rateLimit, createMemoryStore, type RateLimitStore } from '@/lib/rateLimit';

const req = (ip = '9.9.9.9') =>
  new Request('http://localhost/x', { method: 'POST', headers: { 'x-forwarded-for': `${ip}, 10.0.0.1` } });
const base = { route: 't.route', max: 3, windowSeconds: 60 } as const;

describe('rateLimit', () => {
  it('returns 429 with Retry-After and Arabic message after the limit', async () => {
    const store = createMemoryStore();
    for (let i = 0; i < 3; i++) expect(await rateLimit(req(), { ...base, failMode: 'open', store })).toBeNull();
    const res = await rateLimit(req(), { ...base, failMode: 'open', store });
    expect(res?.status).toBe(429);
    expect(Number(res?.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await res!.json()).error).toMatch(/[\u0600-\u06FF]/);
  });

  it('keys by IP and route', async () => {
    const store = createMemoryStore();
    for (let i = 0; i < 4; i++) await rateLimit(req('1.1.1.1'), { ...base, failMode: 'open', store });
    expect(await rateLimit(req('2.2.2.2'), { ...base, failMode: 'open', store })).toBeNull();
    expect(await rateLimit(req('1.1.1.1'), { ...base, route: 'other', failMode: 'open', store })).toBeNull();
  });

  it('window resets after expiry', async () => {
    let t = 0;
    const store = createMemoryStore(() => t);
    for (let i = 0; i < 4; i++) await rateLimit(req(), { ...base, failMode: 'open', store });
    t = 61_000;
    expect(await rateLimit(req(), { ...base, failMode: 'open', store })).toBeNull();
  });

  describe('store failure', () => {
    const broken: RateLimitStore = { hit: async () => { throw new Error('db down'); } };
    it('fails open when configured', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(await rateLimit(req(), { ...base, failMode: 'open', store: broken })).toBeNull();
    });
    it('fails closed (503 + Retry-After) when configured', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const res = await rateLimit(req(), { ...base, failMode: 'closed', store: broken });
      expect(res?.status).toBe(503);
      expect(res?.headers.get('Retry-After')).toBeTruthy();
    });
  });
});

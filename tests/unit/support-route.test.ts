import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '@/app/api/support/route';
import { devMemoryStore } from '@/lib/rateLimit';

const post = (body: unknown, ip = '5.5.5.5', raw?: string) =>
  new Request('http://localhost/api/support', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: raw ?? JSON.stringify(body),
  });
const valid = { name: 'متجر لافندر', contact: '01012345678', message: 'محتاج مساعدة في ربط واتساب' };

describe('POST /api/support', () => {
  beforeEach(() => { devMemoryStore.reset(); vi.spyOn(console, 'info').mockImplementation(() => {}); });

  it('accepts a valid message with 200', async () => {
    const res = await POST(post(valid));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });

  it('rejects bad input with 400 and an Arabic error', async () => {
    for (const bad of [{}, { ...valid, name: '' }, { ...valid, message: 'قصير' }, { ...valid, contact: 'x' }, { ...valid, message: 'م'.repeat(3000) }]) {
      const res = await POST(post(bad));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/[\u0600-\u06FF]/);
    }
    expect((await POST(post(null, '7.7.7.7', '{not json'))).status).toBe(400);
  });

  it('does not log message content', async () => {
    const spy = vi.spyOn(console, 'info');
    await POST(post(valid));
    expect(JSON.stringify(spy.mock.calls)).not.toContain(valid.message);
    expect(JSON.stringify(spy.mock.calls)).not.toContain(valid.contact);
  });

  it('returns 429 after the limit', async () => {
    let last = 200;
    for (let i = 0; i < 6; i++) last = (await POST(post(valid, '6.6.6.6'))).status;
    expect(last).toBe(429);
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '@/app/api/support/route';
import { devMemoryStore } from '@/lib/rateLimit';

const insert = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ supabaseAdmin: { from: vi.fn(() => ({ insert })) } }));

const TOKEN = 'tok-SECRET-123';

const post = (body: unknown, ip = '5.5.5.5', raw?: string) =>
  new Request('http://localhost/api/support', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: raw ?? JSON.stringify(body),
  });
const valid = { name: 'متجر لافندر', contact: '01012345678', message: 'محتاج مساعدة في ربط واتساب' };

describe('POST /api/support', () => {
  beforeEach(() => {
    devMemoryStore.reset();
    insert.mockReset().mockResolvedValue({ error: null });
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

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

  it('stores the row and never takes tenant from the body', async () => {
    await POST(post({ ...valid, tenant_id: 'evil' }));
    expect(insert).toHaveBeenCalledWith({ name: valid.name, contact: valid.contact, message: valid.message });
  });

  it('skips Telegram silently when env is unset', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '');
    vi.stubEnv('TELEGRAM_CHAT_ID', '');
    expect((await POST(post(valid))).status).toBe(200);
    expect(f).not.toHaveBeenCalled();
  });

  it('forwards to Telegram when configured', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', f);
    vi.stubEnv('TELEGRAM_BOT_TOKEN', TOKEN);
    vi.stubEnv('TELEGRAM_CHAT_ID', '42');
    expect((await POST(post(valid))).status).toBe(200);
    expect(f.mock.calls[0][0]).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
  });

  it('keeps success when Telegram fails and never logs the token', async () => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', TOKEN);
    vi.stubEnv('TELEGRAM_CHAT_ID', '42');
    for (const f of [vi.fn().mockRejectedValue(new Error(`fetch failed https://api.telegram.org/bot${TOKEN}/sendMessage`)), vi.fn().mockResolvedValue({ ok: false, status: 500 })]) {
      vi.stubGlobal('fetch', f);
      devMemoryStore.reset();
      expect((await POST(post(valid))).status).toBe(200);
    }
    const logs = JSON.stringify([...(console.error as ReturnType<typeof vi.fn>).mock.calls, ...(console.info as ReturnType<typeof vi.fn>).mock.calls, ...(console.warn as ReturnType<typeof vi.fn>).mock.calls]);
    expect((console.error as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(0);
    expect(logs).not.toContain(TOKEN);
  });

  it('returns 500 when the row cannot be stored', async () => {
    insert.mockResolvedValue({ error: { code: 'x' } });
    expect((await POST(post(valid))).status).toBe(500);
  });
});

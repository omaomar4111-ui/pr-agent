import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET, POST } from '@/app/api/public/chat/[slug]/route';
import { devMemoryStore } from '@/lib/rateLimit';
import { createVisitorToken, verifyVisitorToken } from '@/lib/web/visitor';
import { webProvider } from '@/lib/channels/web';
import { createFakeDb, type Row } from '../helpers/fakes';

const h = vi.hoisted(() => ({
  db: null as unknown as { client: { from: (t: string) => unknown; rpc: (n: string, a: unknown) => unknown }; t: Record<string, Row[]> },
  llm: vi.fn(async () => 'أهلا بيك، تحب تطلب إيه؟'),
  contact: vi.fn(async () => ({ status: 'ok' as string })),
}));

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn(); } }));
vi.mock('@/lib/supabaseClient', () => ({
  supabaseAdmin: { from: (t: string) => h.db.client.from(t), rpc: (n: string, a: unknown) => h.db.client.rpc(n, a) },
}));
vi.mock('@/lib/ai/gemini', () => ({ geminiComplete: h.llm }));
vi.mock('@/lib/ai/buildSystemPrompt', () => ({ buildSystemPrompt: async () => 'sys' }));
vi.mock('@/lib/creditLedger', () => ({
  reserveCredits: async () => ({ ok: true, balance: 5 }), commitCredits: async () => {}, releaseCredits: async () => {},
}));
vi.mock('@/lib/saas/contacts', () => ({ recordActiveContact: h.contact }));

const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });
const get = (slug: string, cookie?: string, after?: string) =>
  GET(new Request(`http://localhost/api/public/chat/${slug}${after ? `?after=${encodeURIComponent(after)}` : ''}`, { headers: cookie ? { cookie } : {} }), ctx(slug));
let n = 0;
const post = (slug: string, body: Record<string, unknown>, cookie?: string, ip = '1.1.1.1', type = 'application/json') =>
  POST(new Request(`http://localhost/api/public/chat/${slug}`, {
    method: 'POST',
    headers: { 'content-type': type, 'x-forwarded-for': ip, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({ clientId: `client-id-${++n}`, ...body }),
  }), ctx(slug));
const cookieOf = (res: Response) => res.headers.get('set-cookie')!.split(';')[0];
type Body = { store: { name: string }; messages: Array<{ from: string; text: string; createdAt: string }> };
const texts = async (res: Response) => ((await res.json()) as Body).messages.map((m) => m.text);

beforeEach(() => {
  vi.stubEnv('CHANNEL_SECRET_KEY', Buffer.alloc(32, 7).toString('base64'));
  devMemoryStore.reset();
  h.db = createFakeDb() as unknown as typeof h.db;
  h.db.t.tenants.push(
    { id: 'tenant-A', slug: 'shop-a', name: 'متجر أ', api_key: 'secret-a' },
    { id: 'tenant-B', slug: 'shop-b', name: 'متجر ب', api_key: 'secret-b' },
  );
  h.llm.mockClear();
  h.contact.mockReset().mockResolvedValue({ status: 'ok' });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('public web chat', () => {
  it('GET returns only the store name, sets an HttpOnly cookie and creates one encrypted web connection', async () => {
    const res = await get('shop-a');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ store: { name: 'متجر أ' }, messages: [] });
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax/);
    expect(res.headers.get('set-cookie')).toContain('Path=/api/public/chat/shop-a;');
    await get('shop-a');
    expect(h.db.t.channel_connections).toHaveLength(1);
    expect(h.db.t.channel_connections[0]).toMatchObject({ tenant_id: 'tenant-A', provider: 'web', status: 'active' });
    expect(h.db.t.channel_connections[0].credentials_enc).not.toBe('{}');
  });

  it('unknown slug and disconnected channel are 404', async () => {
    expect((await get('nope')).status).toBe(404);
    expect((await post('nope', { text: 'hi' })).status).toBe(404);
    await get('shop-a');
    h.db.t.channel_connections[0].status = 'disconnected';
    expect((await post('shop-a', { text: 'hi' })).status).toBe(404);
    expect(h.db.t.messages).toHaveLength(0);
  });

  it('message goes through the pipeline: web customer, stored reply, sent by the outbox', async () => {
    const cookie = cookieOf(await get('shop-a'));
    expect((await post('shop-a', { text: 'عايز هودي', tenantId: 'tenant-B' }, cookie)).status).toBe(200);
    expect(h.db.t.customers[0]).toMatchObject({ tenant_id: 'tenant-A', platform: 'web' });
    expect(h.db.t.conversations[0]).toMatchObject({ tenant_id: 'tenant-A', channel: 'web' });
    await vi.waitFor(() => expect(h.db.t.outbox[0].status).toBe('sent'));
    const body = (await (await get('shop-a', cookie)).json()) as Body;
    expect(body.messages.map((m) => [m.from, m.text])).toEqual([['visitor', 'عايز هودي'], ['bot', 'أهلا بيك، تحب تطلب إيه؟']]);
  });

  it('the visitor can keep writing: sending does not wait for the assistant', async () => {
    let answer = (_: string) => {};
    h.llm.mockImplementationOnce(() => new Promise<string>((r) => { answer = r; }));
    const cookie = cookieOf(await get('shop-a'));
    expect((await post('shop-a', { text: 'سؤال' }, cookie)).status).toBe(200);
    expect(h.db.t.messages).toHaveLength(1);
    await vi.waitFor(() => expect(h.llm).toHaveBeenCalled());
    answer('إجابة');
    await vi.waitFor(async () => expect(await texts(await get('shop-a', cookie))).toContain('إجابة'));
  });

  it('a resend with the same client id is stored and answered once', async () => {
    const cookie = cookieOf(await get('shop-a'));
    for (let i = 0; i < 2; i++) expect((await post('shop-a', { text: 'hi', clientId: 'same-client-id' }, cookie)).status).toBe(200);
    expect(h.db.t.messages).toHaveLength(2);
    expect(h.llm).toHaveBeenCalledTimes(1);
  });

  it('a visitor only reads their own conversation, and a cookie does not work on another store', async () => {
    const one = cookieOf(await post('shop-a', { text: 'رسالة الأول' }));
    const two = cookieOf(await post('shop-a', { text: 'رسالة التاني' }));
    expect(await texts(await get('shop-a', one))).not.toContain('رسالة التاني');
    expect(await texts(await get('shop-a', two))).not.toContain('رسالة الأول');
    expect(await texts(await get('shop-b', one))).toEqual([]);
    expect(await texts(await get('shop-a'))).toEqual([]);
    expect(await texts(await get('shop-a', `${one}x`))).toEqual([]);
  });

  it('cursor, staff messages after handoff, and hidden internal or failed rows', async () => {
    const cookie = cookieOf(await post('shop-a', { text: 'hi' }));
    await vi.waitFor(() => expect(h.db.t.messages).toHaveLength(2));
    const conversation_id = h.db.t.conversations[0].id;
    h.db.t.conversations[0].needs_human = true;
    h.db.t.messages.forEach((m) => { m.created_at = '2026-01-01T00:00:00.000Z'; });
    const at = '2026-01-01T01:00:00.000Z';
    h.db.t.messages.push(
      { id: 's1', conversation_id, sender_type: 'system', direction: 'outbound', content: 'من الموظف', status: 'sent', created_at: at },
      { id: 's2', conversation_id, sender_type: 'system', content: 'ملاحظة داخلية', created_at: at },
      { id: 's3', conversation_id, sender_type: 'agent', content: 'فشلت', status: 'failed', created_at: at },
    );
    const body = (await (await get('shop-a', cookie, at)).json()) as Body;
    expect(body.messages.map((m) => [m.from, m.text])).toEqual([['staff', 'من الموظف']]);
  });

  it('a stop word does not opt a web visitor out', async () => {
    await post('shop-a', { text: 'stop' });
    expect(h.db.t.customers[0].opted_out).toBe(false);
  });

  it('rejects empty, too long, non-JSON and missing client id', async () => {
    expect((await post('shop-a', { text: '  ' })).status).toBe(400);
    expect((await post('shop-a', { text: 'م'.repeat(1001) })).status).toBe(400);
    expect((await post('shop-a', { text: 'م'.repeat(9000) })).status).toBe(413);
    expect((await post('shop-a', { text: 'hi', clientId: 'a:b' })).status).toBe(400);
    expect((await post('shop-a', { text: 'hi' }, undefined, '1.1.1.1', 'text/plain')).status).toBe(415);
    expect(h.db.t.messages).toHaveLength(0);
  });

  it('a refused message (plan limit) is 422 without the reason', async () => {
    h.contact.mockResolvedValue({ status: 'limit_reached' });
    const res = await post('shop-a', { text: 'hi' });
    expect(res.status).toBe(422);
    expect(JSON.stringify(await res.json())).not.toContain('limit');
  });

  it('drops NUL characters, which the database rejects', async () => {
    expect((await post('shop-a', { text: 'ا\u0000ب' })).status).toBe(200);
    expect(h.db.t.messages[0].content).toBe('اب');
  });

  it('limits one visitor across IPs', async () => {
    const cookie = cookieOf(await get('shop-a'));
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await post('shop-a', { text: 'hi' }, cookie, `2.2.2.${i}`)).status;
    expect(last).toBe(429);
  });

  it('limits new visitors per IP', async () => {
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await post('shop-a', { text: 'hi' }, undefined, '3.3.3.3')).status;
    expect(last).toBe(429);
    expect(h.db.t.customers).toHaveLength(30);
  });

  it('POST fails closed when the rate limit store is broken', async () => {
    vi.spyOn(devMemoryStore, 'hit').mockRejectedValue(new Error('down'));
    expect((await post('shop-a', { text: 'hi' })).status).toBe(503);
    expect(h.db.t.messages).toHaveLength(0);
  });
});

describe('web visitor token and provider', () => {
  it('rejects expired, tampered and foreign-store tokens', () => {
    const { token, visitorId } = createVisitorToken('conn-1');
    expect(verifyVisitorToken('conn-1', token)).toBe(visitorId);
    expect(verifyVisitorToken('conn-2', token)).toBeNull();
    expect(verifyVisitorToken('conn-1', token.replace(visitorId, 'other'))).toBeNull();
    expect(verifyVisitorToken('conn-1', token, Date.now() + 91 * 86_400_000)).toBeNull();
  });

  it('send succeeds with no external call', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await webProvider.send({} as never, { to: 'v', text: 't', idempotencyKey: 'reply:1' });
    expect(res).toMatchObject({ ok: true, retryable: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

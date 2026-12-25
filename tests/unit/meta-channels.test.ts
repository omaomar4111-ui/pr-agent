import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], got: [] as { provider: string; messages: { channelExternalId: string; text?: string }[] }[] }));
vi.mock('next/server', async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock('@/lib/supabaseClient', () => ({
  supabaseAdmin: { from: () => { const q = { select: () => q, eq: () => q, then: (f: (v: unknown) => unknown) => f({ data: db.rows, error: null }) }; return q; } },
}));
vi.mock('@/lib/inbound/processInbound', () => ({
  defaultEnqueueReply: async () => {},
  processInboundWith: () => async (provider: string, messages: never[]) => { db.got.push({ provider, messages }); return { accepted: 1, duplicates: 0, dropped: 0 }; },
}));

const KEY = Buffer.alloc(32, 7).toString('base64');
const APP = '123456789';
beforeEach(() => { process.env.CHANNEL_SECRET_KEY = KEY; db.rows = []; db.got = []; });
afterEach(() => vi.unstubAllGlobals());
const load = async () => ({ meta: await import('@/lib/channels/meta'), route: await import('@/app/api/webhooks/meta/[appId]/route'), crypto: await import('@/lib/crypto') });
const ctx = { params: Promise.resolve({ appId: APP }) };
const post = (body: unknown, secret: string) => {
  const raw = JSON.stringify(body);
  return new Request(`https://x.test/api/webhooks/meta/${APP}`, { method: 'POST', body: raw, headers: { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex') } });
};
const dm = (object: string, page: string, message: object) => ({ object, entry: [{ id: page, messaging: [{ sender: { id: 'U1' }, recipient: { id: page }, timestamp: 1_700_000_000_000, message }] }] });

describe('meta webhook', () => {
  it('answers the check only for the token of that app', async () => {
    const { meta, route } = await load();
    const get = (t: string) => route.GET(new Request(`https://x.test/?hub.mode=subscribe&hub.challenge=42&hub.verify_token=${t}`), ctx);
    expect(await (await get(meta.metaVerifyToken(APP))).text()).toBe('42');
    expect((await get(meta.metaVerifyToken('999999999'))).status).toBe(403);
  });

  it('takes signed messages for linked accounts and drops accounts of other apps', async () => {
    const { route, crypto } = await load();
    const row = (id: string, appSecret: string) => ({ provider: 'messenger', external_id: id, credentials_enc: crypto.encryptSecret(JSON.stringify({ accessToken: 't', appSecret })) });
    db.rows = [row('P1', 's1')];
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 400 }));
    expect((await route.POST(post(dm('page', 'P1', { mid: 'm1', text: 'بكام؟' }), 'wrong'), ctx)).status).toBe(401);
    expect(db.got).toHaveLength(0);
    expect((await route.POST(post(dm('page', 'P1', { mid: 'm1', text: 'بكام؟' }), 's1'), ctx)).status).toBe(200);
    expect(db.got[0]).toMatchObject({ provider: 'messenger', messages: [{ channelExternalId: 'P1', text: 'بكام؟' }] });
    expect((await route.POST(post(dm('page', 'OTHER', { mid: 'm2', text: 'x' }), 's1'), ctx)).status).toBe(200);
    expect(db.got).toHaveLength(1);
  });
});

describe('parsing and sending', () => {
  it('skips our own echoes and describes voice notes and photos', async () => {
    const { meta } = await load();
    expect(meta.parseMeta(dm('instagram', 'I1', { mid: 'a', text: 'hi', is_echo: true }))?.messages).toEqual([]);
    expect(meta.parseMeta(dm('instagram', 'I1', { mid: 'b', attachments: [{ type: 'audio' }] }))?.messages[0]).toMatchObject({ kind: 'audio', text: '(رسالة صوتية)' });
    expect(meta.parseMeta({ object: 'user' })).toBeNull();
  });

  it('splits long Arabic by bytes without losing words', async () => {
    const { meta } = await load();
    const text = 'كلمة طويلة شوية '.repeat(100).trim();
    const parts = meta.splitText(text, 950);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((x) => Buffer.byteLength(x) <= 950)).toBe(true);
    expect(parts.join(' ')).toBe(text);
  });

  it('never repeats the first part when a later one fails', async () => {
    const { meta } = await load();
    let n = 0;
    vi.stubGlobal('fetch', async () => (++n === 1 ? Response.json({ message_id: 'x' }) : new Response('{}', { status: 500 })));
    const conn = { id: 'c', tenantId: 't', provider: 'instagram' as const, externalId: 'I1', credentials: { accessToken: 't' }, status: 'active' as const };
    expect(await meta.instagramProvider.send(conn, { to: 'U', text: 'كلمة '.repeat(300), idempotencyKey: 'k' })).toMatchObject({ ok: false, retryable: false });
  });
});

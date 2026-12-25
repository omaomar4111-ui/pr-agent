import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ role: 'owner', after: [] as (() => Promise<void>)[], answered: [] as string[], logged: [] as unknown[], sweeps: 0, updates: [] as { payload: Record<string, unknown>; eq: unknown[][] }[], failAt: 0, rows: [] as Record<string, unknown>[], got: [] as { provider: string; messages: { channelExternalId: string; text?: string }[] }[] }));
vi.mock('next/server', async (orig) => ({ ...(await orig<object>()), after: (f: () => Promise<void>) => { db.after.push(f); } }));
vi.mock('@/lib/outbox/sweep', () => ({ sweepOutbox: () => { db.sweeps++; return true; } }));
vi.mock('@/lib/outbox/drain', () => ({ drainOutbox: async () => ({}) }));
vi.mock('@/lib/observability/logger', () => ({ logError: async (...a: unknown[]) => { db.logged.push(a); } }));
vi.mock('@/lib/apiAuth', async (orig) => ({ ...(await orig<object>()), sessionTenant: async () => ({ tenantId: 't1', role: db.role }) }));
vi.mock('@/lib/supabaseClient', () => ({
  supabaseAdmin: { from: () => {
    let u: (typeof db.updates)[number] | undefined;
    const q = {
      select: () => q, in: () => q, neq: () => q,
      eq: (k: string, v: unknown) => { u?.eq.push([k, v]); return q; },
      update: (payload: Record<string, unknown>) => { db.updates.push((u = { payload, eq: [] })); return q; },
      then: (f: (v: unknown) => unknown) => f({ data: db.rows, error: null }),
    };
    return q;
  } },
}));
vi.mock('@/lib/inbound/processInbound', () => ({
  defaultEnqueueReply: async (m: { messageId: string }) => { db.answered.push(m.messageId); },
  processInboundWith: (enqueue: (m: { messageId: string }) => Promise<void>) => async (provider: string, messages: never[]) => {
    db.got.push({ provider, messages });
    for (let i = 0; i < messages.length; i++) {
      if (db.failAt && i + 1 === db.failAt) throw new Error('store failed');
      await enqueue({ messageId: `id${i + 1}` });
    }
    return { accepted: messages.length, duplicates: 0, dropped: 0 };
  },
}));

const KEY = Buffer.alloc(32, 7).toString('base64');
const APP = '123456789';
beforeEach(() => { process.env.CHANNEL_SECRET_KEY = KEY; db.rows = []; db.got = []; Object.assign(db, { role: 'owner', after: [], answered: [], logged: [], sweeps: 0, updates: [], failAt: 0 }); });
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

describe('a connection that is not finished, or half broken', () => {
  const row = async (id: string, appSecret: string, status = 'active') => {
    const { crypto } = await load();
    return { id: `row-${id}`, provider: 'messenger', external_id: id, status, app_id: APP, credentials_enc: crypto.encryptSecret(JSON.stringify({ accessToken: 't', appSecret })) };
  };
  const two = (a: string, b: string) => ({ object: 'page', entry: [a, b].map((p, i) => dm('page', p, { mid: `m${i}`, text: 'x' }).entry[0]) });
  const send = async (body: unknown) => (await load()).route.POST(post(body, 's1'), ctx);
  const noNames = () => vi.stubGlobal('fetch', async () => new Response('{}', { status: 400 }));

  it('a signed message finishes a pending connection and retries waiting replies', async () => {
    db.rows = [await row('P1', 's1', 'pending')];
    noNames();
    expect((await send(dm('page', 'P1', { mid: 'm1', text: 'x' }))).status).toBe(200);
    expect(db.updates[0]).toMatchObject({ payload: { status: 'active' }, eq: [['id', 'row-P1'], ['status', 'pending']] });
    expect(db.sweeps).toBe(1);
  });

  it('answers what was stored before the batch failed', async () => {
    db.rows = [await row('P1', 's1')];
    db.failAt = 2;
    noNames();
    expect((await send(two('P1', 'P1'))).status).toBe(500);
    await Promise.all(db.after.map((f) => f()));
    expect(db.answered).toEqual(['id1']);
  });

  it('reports once, by id, a linked account whose secret does not match', async () => {
    db.rows = [await row('P1', 's1'), await row('P2', 'old')];
    noNames();
    expect((await send(two('P2', 'P2'))).status).toBe(200);
    expect((await send(two('P1', 'P2'))).status).toBe(200);
    expect(db.logged).toHaveLength(2);
    expect(JSON.stringify(db.logged[0])).not.toContain('old');
  });

  it('a new app secret reaches every connection of the app', async () => {
    const secret = 'b'.repeat(32);
    db.rows = [await row('P1', 'old'), await row('P2', secret)];
    vi.stubGlobal('fetch', async (url: string) => Response.json(String(url).includes('/app?') ? { id: APP } : { data: [] }));
    const { findAssets } = await import('@/lib/channels/metaConnect');
    await findAssets('tok', secret);
    expect(db.updates).toHaveLength(1);
    expect(db.updates[0].eq).toEqual([['id', 'row-P1']]);
    const { decryptSecret } = (await load()).crypto;
    expect(JSON.parse(decryptSecret(db.updates[0].payload.credentials_enc as string))).toEqual({ accessToken: 't', appSecret: secret });
  });

  it('lists pending connections with what to paste in Meta, the token only for owner or admin', async () => {
    db.rows = [await row('P1', 's1', 'pending')];
    const { GET } = await import('@/app/api/channels/connect/route');
    const { NextRequest } = await import('next/server');
    const list = async () => (await (await GET(new NextRequest('https://x.test/api/channels/connect'))).json()).connections[0];
    const owner = await list();
    expect(owner).toMatchObject({ status: 'pending', verifyToken: (await load()).meta.metaVerifyToken(APP) });
    expect(owner.callback).toMatch(new RegExp(`/api/webhooks/meta/${APP}$`));
    expect(owner.credentials_enc).toBeUndefined();
    db.role = 'agent';
    expect((await list()).verifyToken).toBeUndefined();
  });
});

import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as z from '@/lib/channels/zernio';

beforeEach(() => { process.env.CHANNEL_SECRET_KEY = Buffer.alloc(32, 7).toString('base64'); process.env.ZERNIO_API_KEY = 'k'; });
afterEach(() => { vi.unstubAllGlobals(); delete process.env.ZERNIO_API_KEY; });
const event = (over: object = {}, msg: object = {}) => ({
  id: 'e', event: 'message.received', account: { accountId: 'A1' }, sender: { name: 'منى' },
  message: { id: 'm', platformMessageId: 'pm', conversationId: 'C1', platform: 'whatsapp', direction: 'incoming', text: 'بكام؟', attachments: [], sentAt: '2026-12-25T10:00:00Z', ...msg }, ...over,
});

describe('events', () => {
  it('accepts only our signature', () => {
    const sign = (k: string) => createHmac('sha256', k).update('{}').digest('hex');
    expect(z.validZernioSignature(sign(z.webhookSecret()), '{}')).toBe(true);
    for (const bad of [sign('x'), '', null, 'zz']) expect(z.validZernioSignature(bad, '{}')).toBe(false);
  });
  it('reads a customer message and answers to its conversation', () => {
    expect(z.parseZernio(event())).toMatchObject({ type: 'received', provider: 'cloud_api', message: { externalUserId: 'C1', externalUserName: 'منى', text: 'بكام؟', channelExternalId: 'zn:A1' } });
    expect(z.parseZernio(event({}, { platform: 'facebook', text: null, attachments: [{ type: 'audio' }] }))).toMatchObject({ provider: 'messenger', message: { text: '(رسالة صوتية)' } });
  });
  it('ignores tests, other platforms and conversations another app is answering', () => {
    for (const e of [event({ test: true }), event({ metadata: { standby: true } }), event({}, { platform: 'reddit' }), event({ event: 'post.published' }), event({}, { direction: 'outgoing' }), null]) expect(z.parseZernio(e)).toBeNull();
  });
  it('tells the owner typing on the phone from our own replies', () => {
    const sent = (m: object) => z.parseZernio(event({ event: 'message.sent' }, { direction: 'outgoing', ...m }))?.fromPhone;
    expect([sent({ source: 'whatsapp_business_app' }), sent({ sentVia: 'api', source: 'cloud_api' }), sent({})]).toEqual([true, false, null]);
  });
});

describe('who the assistant may answer on WhatsApp', () => {
  const kind = async (messages: unknown, history = 'imported', status = 200) => {
    vi.stubGlobal('fetch', async (url: string) => Response.json(String(url).includes('/health') ? { coexistenceHistorySync: { status: history } } : { messages }, { status }));
    return z.contactKind('C1', 'A1', Date.parse('2026-12-25T00:00:00Z'));
  };
  const fresh = [{ direction: 'incoming', createdAt: '2026-12-25T10:00:00Z' }];
  it('only people whose first ever message came after linking', async () => {
    expect(await kind(fresh)).toBe('new');
    expect(await kind([{ direction: 'incoming', createdAt: '2026-11-01T10:00:00Z' }])).toBe('known');
    expect(await kind([{ direction: 'outgoing', createdAt: '2026-12-25T10:00:00Z' }])).toBe('known');
  });
  it('nobody counts as new when the older chats were not shared', async () => {
    for (const h of ['requested', 'declined', 'already_synced', 'refused']) expect(await kind(fresh, h)).toBeNull();
    expect(await kind([])).toBeNull();
  });
  it('asks again later when the check itself fails', async () => { await expect(kind(fresh, 'imported', 500)).rejects.toThrow(); });
  it("a short owner reply is not mistaken for part of ours", () => {
    expect(z.ownWords('instagram', ['تمام يا فندم، سجلت طلبك'], 'تمام')).toBe(false);
    expect(z.ownWords('instagram', ['تمام يا فندم، سجلت طلبك'], 'تمام يا فندم، سجلت طلبك ')).toBe(true);
  });
});

describe('sending and profiles', () => {
  const conn = { id: 'c', tenantId: 't', provider: 'tiktok' as const, externalId: 'zn:A1', credentials: {}, status: 'active' as const };
  it('sends to the conversation with a key that makes a retry safe', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { calls.push({ url, init }); return Response.json({ data: { messageId: 'x' } }); });
    expect(await z.viaZernio(null).send(conn, { to: 'C1', text: 'أهلا', idempotencyKey: 'reply:1' })).toMatchObject({ ok: true, providerMessageId: 'x' });
    expect(calls[0].url).toContain('/inbox/conversations/C1/messages');
    expect(calls[0].init.headers).toMatchObject({ 'Idempotency-Key': 'reply:1:0' });
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ accountId: 'A1', message: 'أهلا' });
  });
  it('retries only what can work later', async () => {
    const at = async (status: number, code: string) => { vi.stubGlobal('fetch', async () => Response.json({ code }, { status })); return (await z.zernioSend(conn, { to: 'C1', text: 'x', idempotencyKey: 'k' })).retryable; };
    expect([await at(429, 'x'), await at(503, 'x'), await at(403, 'message_allowance_exceeded'), await at(400, 'WINDOW_CLOSED')]).toEqual([true, true, false, false]);
  });
  it('never takes a profile of another shop, even if the filter is ignored', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ profiles: [{ _id: 'P9', externalId: 'other' }] }));
    expect(await z.findProfile('mine')).toBeNull();
  });
});

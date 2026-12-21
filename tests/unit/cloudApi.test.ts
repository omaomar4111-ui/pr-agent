import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { cloudApiProvider as p } from '@/lib/channels/cloudApi';
import { handleInbound, handleVerify } from '@/lib/channels/whatsappWebhook';
import type { ChannelConnection } from '@/lib/channels/types';

const SECRET = 'test-secret';
const sign = (b: string) => 'sha256=' + createHmac('sha256', SECRET).update(b).digest('hex');
const wrap = (messages: unknown[], extra: object = {}) => ({
  entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PN1' }, contacts: [{ wa_id: '201', profile: { name: 'Sara' } }], messages, ...extra } }] }],
});
const conn: ChannelConnection = { id: 'c', tenantId: 't', provider: 'cloud_api', externalId: 'PN1', credentials: { accessToken: 'tok' }, status: 'active' };

beforeEach(() => { process.env.META_APP_SECRET = SECRET; process.env.META_VERIFY_TOKEN = 'vt'; });
afterEach(() => vi.unstubAllGlobals());

describe('verifyWebhook', () => {
  it('accepts valid and rejects wrong/missing signature', () => {
    const body = '{"a":1}';
    expect(p.verifyWebhook(new Headers({ 'x-hub-signature-256': sign(body) }), body)).toBe(true);
    expect(p.verifyWebhook(new Headers({ 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) }), body)).toBe(false);
    expect(p.verifyWebhook(new Headers({ 'x-hub-signature-256': 'sha256=zz' }), body)).toBe(false);
    expect(p.verifyWebhook(new Headers(), body)).toBe(false);
  });
});

describe('parseInbound', () => {
  it('parses text', () => {
    const [m] = p.parseInbound(wrap([{ id: 'w1', from: '201', type: 'text', timestamp: '1700000000', text: { body: 'مرحبا' } }]));
    expect(m).toMatchObject({ providerMessageId: 'w1', externalUserId: '201', externalUserName: 'Sara', kind: 'text', text: 'مرحبا', channelExternalId: 'PN1' });
  });
  it('parses image', () => {
    const [m] = p.parseInbound(wrap([{ id: 'w2', from: '201', type: 'image', timestamp: '1', image: { id: 'media1' } }]));
    expect(m).toMatchObject({ kind: 'image', mediaRef: 'media1' });
  });
  it('ignores status updates and garbage', () => {
    expect(p.parseInbound({ entry: [{ changes: [{ value: { statuses: [{ id: 'x' }] } }] }] })).toEqual([]);
    expect(p.parseInbound(null)).toEqual([]);
  });
});

describe('send', () => {
  const stub = (status: number, json: unknown) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(json), { status })));
  const msg = { to: '201', text: 'hi', idempotencyKey: 'k' };
  it('success', async () => {
    stub(200, { messages: [{ id: 'wamid' }] });
    expect(await p.send(conn, msg)).toEqual({ ok: true, providerMessageId: 'wamid', retryable: false });
  });
  it('24h window error is non-retryable window_closed', async () => {
    stub(400, { error: { code: 131047, message: 're-engagement' } });
    expect(await p.send(conn, msg)).toMatchObject({ ok: false, retryable: false, errorCode: 'window_closed' });
  });
  it('rate limit retryable, 5xx provider_down', async () => {
    stub(429, { error: { code: 130429 } });
    expect(await p.send(conn, msg)).toMatchObject({ retryable: true, errorCode: 'rate_limited' });
    stub(503, {});
    expect(await p.send(conn, msg)).toMatchObject({ retryable: true, errorCode: 'provider_down' });
  });
});

describe('webhook handlers', () => {
  const deps = (fn = vi.fn(async () => ({ accepted: 1, duplicates: 0, dropped: 0 }))) =>
    ({ provider: p, processInbound: fn, verifyToken: () => process.env.META_VERIFY_TOKEN });
  const post = (body: string, sig?: string) =>
    new Request('http://x/api/webhooks/whatsapp', { method: 'POST', body, headers: sig ? { 'x-hub-signature-256': sig } : {} });

  it('GET challenge', async () => {
    const ok = handleVerify(new Request('http://x?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=123'), deps());
    expect(ok.status).toBe(200); expect(await ok.text()).toBe('123');
    expect(handleVerify(new Request('http://x?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=1'), deps()).status).toBe(403);
  });
  it('POST bad signature -> 401, processInbound not called', async () => {
    const fn = vi.fn(async () => ({ accepted: 0, duplicates: 0, dropped: 0 }));
    expect((await handleInbound(post('{}', 'sha256=00'), deps(fn))).status).toBe(401);
    expect(fn).not.toHaveBeenCalled();
  });
  it('POST valid -> calls processInbound with parsed messages, 200', async () => {
    const fn = vi.fn(async () => ({ accepted: 1, duplicates: 0, dropped: 0 }));
    const body = JSON.stringify(wrap([{ id: 'w1', from: '201', type: 'text', timestamp: '1', text: { body: 'x' } }]));
    expect((await handleInbound(post(body, sign(body)), deps(fn))).status).toBe(200);
    expect(fn).toHaveBeenCalledWith('cloud_api', [expect.objectContaining({ providerMessageId: 'w1' })]);
  });
  it('POST status-only -> 200 without processInbound', async () => {
    const fn = vi.fn(async () => ({ accepted: 0, duplicates: 0, dropped: 0 }));
    const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{}] } }] }] });
    expect((await handleInbound(post(body, sign(body)), deps(fn))).status).toBe(200);
    expect(fn).not.toHaveBeenCalled();
  });
});

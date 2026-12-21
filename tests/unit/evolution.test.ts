import { describe, it, expect } from 'vitest';
import { createEvolutionProvider, instanceSecret, instanceNameFor } from '@/lib/channels/evolution';
import { handleInbound } from '@/lib/channels/whatsappWebhook';
import type { ChannelConnection } from '@/lib/channels/types';

const MASTER = 'master-test';
const conn: ChannelConnection = { id: 'c', tenantId: 't', provider: 'evolution', externalId: 'inst1', credentials: {}, status: 'active' };
const mk = (fetchFn: typeof fetch) =>
  createEvolutionProvider({ baseUrl: 'http://evo.test/', apiKey: 'k', webhookSecret: MASTER, publicUrl: 'https://app.test', fetchFn });
const resp = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const upsert = (key: object, message: object = { conversation: 'hi' }) =>
  ({ event: 'messages.upsert', instance: 'inst1', data: { key, message, pushName: 'Sara', messageTimestamp: 1700000000 } });

describe('parseInbound', () => {
  const p = mk(resp(200, {}));
  it('converts text payload', () => {
    const [m] = p.parseInbound(upsert({ remoteJid: '201@s.whatsapp.net', fromMe: false, id: 'A1' }));
    expect(m).toMatchObject({ providerMessageId: 'A1', externalUserId: '201', externalUserName: 'Sara', kind: 'text', text: 'hi', channelExternalId: 'inst1' });
  });
  it('ignores fromMe, groups, other events', () => {
    expect(p.parseInbound(upsert({ remoteJid: '201@s.whatsapp.net', fromMe: true, id: 'A2' }))).toEqual([]);
    expect(p.parseInbound(upsert({ remoteJid: '1@g.us', fromMe: false, id: 'A3' }))).toEqual([]);
    expect(p.parseInbound({ event: 'connection.update', data: {} })).toEqual([]);
  });
  it('classifies audio', () => {
    const [m] = p.parseInbound(upsert({ remoteJid: '201@s.whatsapp.net', id: 'A4' }, { audioMessage: {} }));
    expect(m.kind).toBe('audio');
  });
});

describe('verifyWebhook', () => {
  const p = mk(resp(200, {}));
  const body = JSON.stringify({ instance: 'inst1' });
  it('accepts the per-instance secret only', () => {
    expect(p.verifyWebhook(new Headers({ 'x-webhook-secret': instanceSecret(MASTER, 'inst1') }), body)).toBe(true);
    expect(p.verifyWebhook(new Headers({ 'x-webhook-secret': instanceSecret(MASTER, 'other') }), body)).toBe(false);
    expect(p.verifyWebhook(new Headers(), body)).toBe(false);
    expect(p.verifyWebhook(new Headers({ 'x-webhook-secret': 'x' }), 'not json')).toBe(false);
  });
});

describe('webhook handler', () => {
  it('401 without secret; calls processInbound with it; skips fromMe', async () => {
    const p = mk(resp(200, {}));
    const calls: unknown[][] = [];
    const deps = { provider: p, processInbound: async (...a: unknown[]) => { calls.push(a); return { accepted: 1, duplicates: 0, dropped: 0 }; }, verifyToken: () => undefined };
    const body = JSON.stringify(upsert({ remoteJid: '201@s.whatsapp.net', id: 'B1' }));
    const bad = await handleInbound(new Request('http://x', { method: 'POST', body }), deps);
    expect(bad.status).toBe(401);
    const h = { 'x-webhook-secret': instanceSecret(MASTER, 'inst1') };
    const ok = await handleInbound(new Request('http://x', { method: 'POST', body, headers: h }), deps);
    expect(ok.status).toBe(200);
    expect(calls).toHaveLength(1);
    await handleInbound(new Request('http://x', { method: 'POST', headers: h, body: JSON.stringify(upsert({ remoteJid: '201@s.whatsapp.net', fromMe: true, id: 'B2' })) }), deps);
    expect(calls).toHaveLength(1);
  });
});

describe('send', () => {
  const msg = { to: '201', text: 'x', idempotencyKey: 'k' };
  it('success', async () => {
    expect(await mk(resp(201, { key: { id: 'S1' } })).send(conn, msg)).toEqual({ ok: true, providerMessageId: 'S1', retryable: false });
  });
  it('classifies failures', async () => {
    expect(await mk(resp(401, {})).send(conn, msg)).toMatchObject({ ok: false, errorCode: 'unauthorized', retryable: false });
    expect(await mk(resp(429, {})).send(conn, msg)).toMatchObject({ errorCode: 'rate_limited', retryable: true });
    expect(await mk(resp(503, {})).send(conn, msg)).toMatchObject({ errorCode: 'provider_down', retryable: true });
    expect(await mk(resp(400, {})).send(conn, msg)).toMatchObject({ errorCode: 'invalid_recipient', retryable: false });
    const boom = (async () => { throw new Error('net'); }) as unknown as typeof fetch;
    expect(await mk(boom).send(conn, msg)).toMatchObject({ errorCode: 'provider_down', retryable: true });
  });
});

describe('instance lifecycle', () => {
  it('createInstance registers webhook with derived secret and returns QR', async () => {
    let sent: { url: string; body: { webhook: { headers: Record<string, string> } } } | undefined;
    const f = (async (url: string, init: RequestInit) => { sent = { url, body: JSON.parse(String(init.body)) }; return new Response(JSON.stringify({ qrcode: { base64: 'QR' } }), { status: 201 }); }) as unknown as typeof fetch;
    const r = await mk(f).createInstance('tenant-1');
    expect(r).toEqual({ instanceName: instanceNameFor('tenant-1'), qrBase64: 'QR' });
    expect(sent!.url).toBe('http://evo.test/instance/create');
    expect(sent!.body.webhook.headers['x-webhook-secret']).toBe(instanceSecret(MASTER, r.instanceName));
  });
  it('getInstanceStatus maps states', async () => {
    expect(await mk(resp(200, { instance: { state: 'open' } })).getInstanceStatus('i')).toBe('open');
    expect(await mk(resp(200, { instance: { state: 'close' } })).getInstanceStatus('i')).toBe('close');
    expect(await mk(resp(200, { instance: { state: 'connecting' } })).getInstanceStatus('i')).toBe('connecting');
    await expect(mk(resp(500, {})).getInstanceStatus('i')).rejects.toThrow();
  });
});

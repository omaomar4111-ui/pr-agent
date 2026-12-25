import { createHmac, timingSafeEqual } from 'node:crypto';
import { splitText, UNREAD } from './meta';
import type { ChannelProvider, InboundMessage, ProviderKind, SendResult } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * One-tap linking through Zernio, whose apps Meta and TikTok already approved. The merchant signs in on
 * their own account; nobody creates a developer app. One Zernio profile per shop, found by our tenant id.
 */
const API = 'https://zernio.com/api/v1';
export const LINK_KINDS = { whatsapp: 'cloud_api', instagram: 'instagram', facebook: 'messenger', tiktok: 'tiktok' } as const;
export type LinkPlatform = keyof typeof LINK_KINDS;
export const isLinkPlatform = (v: unknown): v is LinkPlatform => typeof v === 'string' && Object.hasOwn(LINK_KINDS, v);
/** Connections made this way are stored under this prefix, apart from ones made with a merchant's own Meta app. */
export const PREFIX = 'zn:';

export const zernioEnabled = () => !!process.env.ZERNIO_API_KEY;
/** Accounts beyond the free ones cost money, so more need a decision, not a click. */
export const maxAccounts = () => Math.max(0, Number(process.env.ZERNIO_MAX_ACCOUNTS ?? 2) || 0);

export class ZernioError extends Error { constructor(public status: number, public code: string) { super(`zernio ${status} ${code}`); } }

export async function zernio(path: string, init: { method?: string; body?: unknown; key?: string; timeoutMs?: number } = {}): Promise<any> {
  const key = process.env.ZERNIO_API_KEY;
  if (!key) throw new ZernioError(0, 'not_configured');
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${key}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.key ? { 'Idempotency-Key': init.key } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init.timeoutMs ?? 12_000),
    });
  } catch {
    throw new ZernioError(503, 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ZernioError(res.status, String(data?.code ?? data?.type ?? 'failed').slice(0, 60));
  return data;
}

export function webhookSecret(): string {
  const key = process.env.CHANNEL_SECRET_KEY;
  if (!key) throw new Error('CHANNEL_SECRET_KEY is not set');
  return createHmac('sha256', key).update('zernio-webhook').digest('hex');
}

export function validZernioSignature(header: string | null, raw: string): boolean {
  if (!header) return false;
  const expected = createHmac('sha256', webhookSecret()).update(raw).digest();
  const given = Buffer.from(header, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const EVENTS = ['message.received', 'message.sent'];
/** Zernio tells us about messages at one address for all shops. */
export async function ensureWebhook(url: string): Promise<void> {
  const { webhooks } = await zernio('/webhooks/settings');
  const mine = (webhooks ?? []).find((w: any) => w.url === url);
  const body = { name: 'PR Agent', url, secret: webhookSecret(), events: EVENTS, isActive: true };
  if (!mine) await zernio('/webhooks/settings', { method: 'POST', body });
  else if (!mine.isActive || !EVENTS.every((e) => mine.events?.includes(e))) await zernio('/webhooks/settings', { method: 'PUT', body: { ...body, webhookId: mine._id } });
}

export async function findProfile(tenantId: string): Promise<string | null> {
  const { profiles } = await zernio(`/profiles?externalId=${encodeURIComponent(tenantId)}`);
  // Checked again here: a filter that is ignored must never hand us another shop's profile.
  return (profiles ?? []).find((p: any) => p.externalId === tenantId)?._id ?? null;
}
export async function ensureProfile(tenantId: string): Promise<string> {
  const found = await findProfile(tenantId);
  if (found) return found;
  const made = await zernio('/profiles', { method: 'POST', body: { name: `shop ${tenantId}`, externalId: tenantId } });
  if (!made.profile?._id) throw new ZernioError(502, 'no_profile');
  return made.profile._id;
}

export interface LinkedAccount { id: string; platform: LinkPlatform; label: string; ok: boolean }
export async function listAccounts(profileId?: string): Promise<LinkedAccount[]> {
  const { accounts } = await zernio(`/accounts${profileId ? `?profileId=${encodeURIComponent(profileId)}` : ''}`);
  return (accounts ?? [])
    .filter((a: any) => isLinkPlatform(a.platform) && a._id && (!profileId || (typeof a.profileId === 'string' ? a.profileId : a.profileId?._id) === profileId))
    .map((a: any) => ({ id: String(a._id), platform: a.platform, label: String(a.displayName || a.username || '').slice(0, 120), ok: a.isActive !== false && !a.needsReconnection }));
}

export async function connectUrl(platform: LinkPlatform, profileId: string, back: string): Promise<string> {
  const q = new URLSearchParams({ profileId, redirect_url: back, brandName: 'PR Agent' });
  const { authUrl } = await zernio(`/connect/${platform}?${q}`);
  if (typeof authUrl !== 'string' || !authUrl.startsWith('https://')) throw new ZernioError(502, 'no_url');
  return authUrl;
}

export interface ZernioEvent {
  type: 'received' | 'sent';
  provider: ProviderKind;
  accountId: string;
  message: InboundMessage;
  /** sent only: true when WhatsApp says it was typed on the phone, null when unknown. */
  fromPhone?: boolean | null;
}

export function parseZernio(body: any): ZernioEvent | null {
  const type = body?.event === 'message.received' ? 'received' : body?.event === 'message.sent' ? 'sent' : null;
  const m = body?.message;
  const accountId = String(body?.account?.accountId ?? body?.account?.id ?? '');
  // standby: another app is answering this conversation.
  if (!type || body.test || body.metadata?.standby || !m?.conversationId || !accountId || !isLinkPlatform(m.platform)) return null;
  if (type === 'received' && m.direction !== 'incoming') return null;
  const file = String(m.attachments?.[0]?.type ?? '');
  const text = typeof m.text === 'string' && m.text.trim() ? m.text : undefined;
  const kind: InboundMessage['kind'] = file === 'image' ? 'image' : file === 'audio' ? 'audio' : file ? 'other' : 'text';
  if (!text && !file) return null;
  const provider = LINK_KINDS[m.platform as LinkPlatform];
  const s = body.sender ?? m.sender ?? {};
  return {
    type, provider, accountId,
    fromPhone: type === 'sent' ? (m.sentVia === 'api' ? false : m.source === 'whatsapp_business_app' || m.sentVia === 'human' ? true : m.source ? false : null) : undefined,
    message: {
      providerMessageId: String(m.platformMessageId || m.id),
      // Replies go to the conversation, which is one per customer and account.
      externalUserId: String(m.conversationId),
      externalUserName: type === 'received' ? (String(s.name || s.username || s.phoneNumber || '').slice(0, 100) || undefined) : undefined,
      kind, text: text ?? UNREAD[kind],
      receivedAt: new Date(Date.parse(m.sentAt) || Date.now()),
      channelExternalId: PREFIX + accountId,
    },
  };
}

/** WhatsApp only: did Meta hand over the older chats? Without them, old friends and new customers look the same. */
export async function historyStatus(accountId: string, timeoutMs = 3_500): Promise<string | null> {
  const d = await zernio(`/accounts/${encodeURIComponent(accountId)}/health`, { timeoutMs });
  return (d.coexistenceHistorySync ?? d.account?.coexistenceHistorySync)?.status ?? null;
}

/**
 * 'new' only when the older chats were imported and this person's first ever message came to us after linking.
 * Null when that cannot be known. Throws when Zernio is down, so the message comes again.
 */
export async function contactKind(conversationId: string, accountId: string, linkedAt: number): Promise<'new' | 'known' | null> {
  const [history, thread] = await Promise.all([
    historyStatus(accountId),
    zernio(`/inbox/conversations/${encodeURIComponent(conversationId)}/messages?accountId=${encodeURIComponent(accountId)}&sortOrder=asc&limit=1`, { timeoutMs: 3_500 }),
  ]);
  const first = thread.messages?.[0];
  const at = Date.parse(first?.sentAt ?? first?.createdAt ?? '');
  if (first?.direction === 'outgoing' || at < linkedAt) return 'known';
  return history === 'imported' && first && Number.isFinite(at) && Number.isFinite(linkedAt) ? 'new' : null;
}

const MAX_BYTES: Partial<Record<ProviderKind, number>> = { instagram: 950, messenger: 1900, tiktok: 5000, cloud_api: 4000 };

export const zernioSend: ChannelProvider['send'] = async (conn, msg): Promise<SendResult> => {
  const accountId = conn.externalId.slice(PREFIX.length);
  let id: string | undefined;
  for (const [i, message] of splitText(msg.text, MAX_BYTES[conn.provider] ?? 950).entries()) {
    try {
      const r = await zernio(`/inbox/conversations/${encodeURIComponent(msg.to)}/messages`, { method: 'POST', body: { accountId, message }, key: `${msg.idempotencyKey}:${i}` });
      id = r?.data?.messageId;
    } catch (e) {
      const { status, code } = e instanceof ZernioError ? e : new ZernioError(503, 'failed');
      const error = `zernio ${status} ${code}`;
      // Every part has its own key, so trying again never repeats a part that arrived.
      if (status === 429) return { ok: false, retryable: true, errorCode: 'rate_limited', error };
      if (status >= 500 || status === 409) return { ok: false, retryable: true, errorCode: 'provider_down', error };
      if (/window|template_required/i.test(code)) return { ok: false, retryable: false, errorCode: 'window_closed', error };
      return { ok: false, retryable: false, errorCode: status === 404 ? 'invalid_recipient' : 'unauthorized', error };
    }
  }
  return { ok: true, retryable: false, providerMessageId: id };
};

/** Same channel, two ways of linking: the stored id says which one sends. */
export const viaZernio = (own: Pick<ChannelProvider, 'send'> | null): Pick<ChannelProvider, 'send'> => ({
  send: (conn, msg) => {
    if (conn.externalId.startsWith(PREFIX)) return zernioSend(conn, msg);
    return own ? own.send(conn, msg) : Promise.resolve({ ok: false, retryable: false, errorCode: 'unauthorized', error: 'no sender' });
  },
});

/** True when a message seen on the platform is one we sent ourselves, whole or as one of its parts. */
export const ownWords = (provider: ProviderKind, recent: string[], seen: string): boolean =>
  recent.some((r) => r.trim() === seen.trim() || splitText(r, MAX_BYTES[provider] ?? 950).includes(seen.trim()));

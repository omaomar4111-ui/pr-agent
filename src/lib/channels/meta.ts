import { createHmac, timingSafeEqual } from 'node:crypto';
import { cloudApiProvider } from './cloudApi';
import type { ChannelProvider, InboundMessage, ProviderKind, SendResult } from './types';

export const GRAPH = 'https://graph.facebook.com/v26.0';
export type MetaKind = 'cloud_api' | 'messenger' | 'instagram';
export const META_KINDS: MetaKind[] = ['cloud_api', 'messenger', 'instagram'];
export const isMetaKind = (v: unknown): v is MetaKind => META_KINDS.includes(v as MetaKind);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** Derived, so Meta's check can be answered before anything is stored. */
export function metaVerifyToken(appId: string): string {
  const key = process.env.CHANNEL_SECRET_KEY;
  if (!key) throw new Error('CHANNEL_SECRET_KEY is not set');
  return createHmac('sha256', key).update(`meta-verify:${appId}`).digest('hex');
}

export function validSignature(secret: string, header: string | null, raw: string): boolean {
  if (!secret || !header?.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  const given = Buffer.from(header.slice(7), 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** What the assistant is told when the customer sent something it cannot open. */
export const UNREAD: Partial<Record<InboundMessage['kind'], string>> = { audio: '(رسالة صوتية)', image: '(صورة)', other: '(ملف)' };

function parsePageEvents(body: Obj): InboundMessage[] {
  const out: InboundMessage[] = [];
  for (const entry of list(body.entry))
    for (const e of list(entry.messaging)) {
      const m = isObj(e.message) ? e.message : null;
      const from = isObj(e.sender) ? String(e.sender.id ?? '') : '';
      // Echoes are our own replies, or the owner's from the phone.
      if (!m || m.is_echo || m.is_deleted || !m.mid || !from) continue;
      const type = String(list(m.attachments)[0]?.type ?? '');
      const text = typeof m.text === 'string' ? m.text : undefined;
      const kind = type === 'image' ? 'image' : type === 'audio' ? 'audio' : text ? 'text' : 'other';
      out.push({
        providerMessageId: String(m.mid), externalUserId: from, kind, text,
        receivedAt: new Date(Number(e.timestamp) || Date.now()), channelExternalId: String(entry.id ?? ''),
      });
    }
  return out;
}

/** Any Meta webhook body -> which channel it is for and the customer messages in it. */
export function parseMeta(body: unknown): { provider: MetaKind; messages: InboundMessage[] } | null {
  if (!isObj(body)) return null;
  const provider = ({ whatsapp_business_account: 'cloud_api', page: 'messenger', instagram: 'instagram' } as Record<string, MetaKind>)[String(body.object)];
  if (!provider) return null;
  const found = provider === 'cloud_api' ? cloudApiProvider.parseInbound(body) : parsePageEvents(body);
  return { provider, messages: found.map((m) => (m.text || !UNREAD[m.kind] ? m : { ...m, text: UNREAD[m.kind] })) };
}

/** Splits at a space or line where possible; sizes are UTF-8 bytes, as Instagram counts them. */
export function splitText(text: string, maxBytes: number): string[] {
  const parts: string[] = [];
  let part = '';
  for (const word of text.split(/(?<=\s)/)) {
    for (const piece of Buffer.byteLength(word) > maxBytes ? [...word] : [word]) {
      if (part && Buffer.byteLength(part + piece) > maxBytes) { parts.push(part.trim()); part = ''; }
      part += piece;
    }
  }
  if (part.trim()) parts.push(part.trim());
  return parts.filter(Boolean);
}

function failure(status: number, json: unknown): SendResult {
  const err = isObj(json) && isObj(json.error) ? json.error : {};
  const code = Number(err.code);
  const sub = Number(err.error_subcode);
  const error = `meta ${code || status}${sub ? `/${sub}` : ''}`;
  if (sub === 2018278 || sub === 2534022) return { ok: false, retryable: false, errorCode: 'window_closed', error };
  if (code === 551 || sub === 2018001) return { ok: false, retryable: false, errorCode: 'invalid_recipient', error };
  if (code === 190 || code === 10 || code === 200 || status === 401) return { ok: false, retryable: false, errorCode: 'unauthorized', error };
  if (code === 613 || code === 4 || code === 32 || code === 80006 || status === 429) return { ok: false, retryable: true, errorCode: 'rate_limited', error };
  return { ok: false, retryable: status >= 500 || code === 1200, errorCode: status >= 500 ? 'provider_down' : undefined, error };
}

function pageProvider(kind: 'messenger' | 'instagram', maxBytes: number): ChannelProvider {
  return {
    kind,
    verifyWebhook: () => false, // Checked per app in the webhook route.
    parseInbound: (body) => (isObj(body) ? parsePageEvents(body) : []),
    async send(conn, msg) {
      const token = conn.credentials.accessToken;
      if (!token) return { ok: false, retryable: false, errorCode: 'unauthorized', error: 'missing credentials' };
      let id: string | undefined;
      for (const [i, text] of splitText(msg.text, maxBytes).entries()) {
        let r: SendResult;
        try {
          const res = await fetch(`${GRAPH}/me/messages`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ recipient: { id: msg.to }, messaging_type: 'RESPONSE', message: { text } }),
            signal: AbortSignal.timeout(10_000),
          });
          const json: unknown = await res.json().catch(() => null);
          r = res.ok ? { ok: true, retryable: false, providerMessageId: isObj(json) ? String(json.message_id ?? '') : undefined } : failure(res.status, json);
        } catch {
          r = { ok: false, retryable: true, errorCode: 'provider_down', error: 'network' };
        }
        // A later part failing must not send the first part again.
        if (!r.ok) return i ? { ...r, retryable: false } : r;
        id = r.providerMessageId;
      }
      return { ok: true, retryable: false, providerMessageId: id };
    },
  };
}
export const messengerProvider = pageProvider('messenger', 1900);
export const instagramProvider = pageProvider('instagram', 950);

/** The customer's name on Messenger and Instagram; nothing when Meta does not share it. */
export async function customerName(provider: ProviderKind, userId: string, token: string): Promise<string | undefined> {
  try {
    const fields = provider === 'instagram' ? 'name,username' : 'first_name,last_name';
    const r = await fetch(`${GRAPH}/${encodeURIComponent(userId)}?fields=${fields}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(2_000) });
    const d = (await r.json()) as Record<string, string>;
    if (!r.ok) return undefined;
    return (d.name || [d.first_name, d.last_name].filter(Boolean).join(' ') || d.username || '').slice(0, 100) || undefined;
  } catch {
    return undefined;
  }
}

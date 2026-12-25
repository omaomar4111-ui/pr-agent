import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  ChannelConnection, ChannelProvider, InboundMessage, OutboundMessage, SendResult,
} from './types';

const GRAPH = 'https://graph.facebook.com/v26.0';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
/** Reactions and notices, not something to answer. */
const SKIP = new Set(['reaction', 'system', 'unsupported', 'ephemeral', 'request_welcome']);

/** The words on the button or list row the customer pressed. */
function pressed(m: Obj): string | undefined {
  const i = isObj(m.interactive) ? m.interactive : {};
  const r = isObj(i.button_reply) ? i.button_reply : isObj(i.list_reply) ? i.list_reply : null;
  const title = m.type === 'button' && isObj(m.button) ? m.button.text : m.type === 'interactive' ? r?.title : undefined;
  return typeof title === 'string' && title ? title : undefined;
}

export const cloudApiProvider: ChannelProvider = {
  kind: 'cloud_api',

  verifyWebhook(headers, rawBody) {
    const secret = process.env.META_APP_SECRET;
    const header = headers.get('x-hub-signature-256');
    if (!secret || !header || !header.startsWith('sha256=')) return false;
    const expected = createHmac('sha256', secret).update(rawBody).digest();
    const given = Buffer.from(header.slice(7), 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  },

  parseInbound(body) {
    const out: InboundMessage[] = [];
    if (!isObj(body) || !Array.isArray(body.entry)) return out;
    for (const entry of body.entry) {
      const changes = isObj(entry) && Array.isArray(entry.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = isObj(change) && isObj(change.value) ? change.value : null;
        if (!value || !Array.isArray(value.messages)) continue; // statuses etc. ignored
        const meta = isObj(value.metadata) ? value.metadata : {};
        const channelExternalId = String(meta.phone_number_id ?? '');
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];
        for (const m of value.messages) {
          if (!isObj(m) || !m.id || !m.from || SKIP.has(String(m.type))) continue;
          const from = String(m.from);
          const contact = contacts.find((c) => isObj(c) && c.wa_id === from);
          const name = isObj(contact) && isObj(contact.profile) ? contact.profile.name : undefined;
          const type = String(m.type);
          const choice = pressed(m);
          const msg: InboundMessage = {
            providerMessageId: String(m.id),
            externalUserId: from,
            kind: type === 'text' || choice ? 'text' : type === 'image' ? 'image' : type === 'audio' ? 'audio' : 'other',
            receivedAt: new Date(Number(m.timestamp) * 1000 || Date.now()),
            channelExternalId,
          };
          if (typeof name === 'string') msg.externalUserName = name;
          if (choice) msg.text = choice;
          if (type === 'text' && isObj(m.text)) msg.text = String(m.text.body ?? '');
          if (type === 'image' && isObj(m.image)) {
            msg.mediaRef = String(m.image.id ?? '');
            if (typeof m.image.caption === 'string') msg.text = m.image.caption;
          }
          if (type === 'audio' && isObj(m.audio)) msg.mediaRef = String(m.audio.id ?? '');
          out.push(msg);
        }
      }
    }
    return out;
  },

  async send(conn: ChannelConnection, msg: OutboundMessage): Promise<SendResult> {
    const token = conn.credentials.accessToken;
    if (!token) return { ok: false, retryable: false, errorCode: 'unauthorized', error: 'missing credentials' };
    let res: Response;
    try {
      res = await fetch(`${GRAPH}/${conn.externalId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp', to: msg.to, type: 'text', text: { body: msg.text },
        }),
      });
    } catch (e) {
      return { ok: false, retryable: true, errorCode: 'provider_down', error: (e as Error).message };
    }
    const json: unknown = await res.json().catch(() => null);
    if (res.ok) {
      const id = isObj(json) && Array.isArray(json.messages) && isObj(json.messages[0])
        ? String(json.messages[0].id) : undefined;
      return { ok: true, providerMessageId: id, retryable: false };
    }
    const err = isObj(json) && isObj(json.error) ? json.error : {};
    const code = Number(err.code);
    const error = typeof err.message === 'string' ? err.message : `http ${res.status}`;
    if (code === 131047 || code === 131051) return { ok: false, retryable: false, errorCode: 'window_closed', error };
    if (code === 131026 || code === 131030) return { ok: false, retryable: false, errorCode: 'invalid_recipient', error };
    if (code === 190 || res.status === 401) return { ok: false, retryable: false, errorCode: 'unauthorized', error };
    if (code === 130429 || code === 80007 || res.status === 429) return { ok: false, retryable: true, errorCode: 'rate_limited', error };
    return { ok: false, retryable: res.status >= 500, errorCode: res.status >= 500 ? 'provider_down' : undefined, error };
  },
};

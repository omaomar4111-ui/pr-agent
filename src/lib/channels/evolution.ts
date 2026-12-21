import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  ChannelConnection, ChannelProvider, InboundMessage, OutboundMessage, SendResult,
} from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
type FetchFn = typeof fetch;

export interface EvolutionConfig {
  baseUrl?: string;
  apiKey?: string;
  webhookSecret?: string; // server-side master secret; per-instance secrets derive from it
  publicUrl?: string; // our public base URL, used to register the webhook
  fetchFn?: FetchFn;
}

const envConfig = (): EvolutionConfig => ({
  baseUrl: process.env.EVOLUTION_API_URL,
  apiKey: process.env.EVOLUTION_API_KEY,
  webhookSecret: process.env.EVOLUTION_WEBHOOK_SECRET,
  publicUrl: process.env.NEXT_PUBLIC_APP_URL,
});

/** Per-instance webhook secret: HMAC(master, instanceName). Nothing stored. */
export function instanceSecret(master: string, instanceName: string): string {
  return createHmac('sha256', master).update(instanceName).digest('hex');
}

export function instanceNameFor(tenantId: string): string {
  return `pr-${tenantId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32)}`;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createEvolutionProvider(cfg: EvolutionConfig = {}): ChannelProvider & {
  createInstance(tenantId: string): Promise<{ instanceName: string; qrBase64: string }>;
  getInstanceStatus(instanceName: string): Promise<'connecting' | 'open' | 'close'>;
} {
  const c = () => ({ ...envConfig(), ...cfg });
  const f = (): FetchFn => c().fetchFn ?? fetch;
  const base = () => (c().baseUrl ?? '').replace(/\/+$/, '');

  return {
    kind: 'evolution',

    verifyWebhook(headers, rawBody) {
      const master = c().webhookSecret;
      const given = headers.get('x-webhook-secret');
      if (!master || !given) return false;
      let instance = '';
      try {
        const b: unknown = JSON.parse(rawBody);
        if (isObj(b) && typeof b.instance === 'string') instance = b.instance;
      } catch { return false; }
      if (!instance) return false;
      return safeEqual(given, instanceSecret(master, instance));
    },

    parseInbound(body) {
      const out: InboundMessage[] = [];
      if (!isObj(body)) return out;
      const ev = typeof body.event === 'string' ? body.event.toLowerCase().replace('_', '.') : '';
      if (ev && ev !== 'messages.upsert') return out;
      const data = body.data;
      const items = Array.isArray(data) ? data : isObj(data) && Array.isArray(data.messages) ? data.messages : [data];
      const channelExternalId = typeof body.instance === 'string' ? body.instance : '';
      for (const m of items) {
        if (!isObj(m) || !isObj(m.key)) continue;
        if (m.key.fromMe === true) continue;
        const jid = typeof m.key.remoteJid === 'string' ? m.key.remoteJid : '';
        if (!jid || jid.endsWith('@g.us') || !m.key.id) continue;
        const msg = isObj(m.message) ? m.message : {};
        let kind: InboundMessage['kind'] = 'other';
        let text: string | undefined;
        if (typeof msg.conversation === 'string') { kind = 'text'; text = msg.conversation; }
        else if (isObj(msg.extendedTextMessage) && typeof msg.extendedTextMessage.text === 'string') {
          kind = 'text'; text = msg.extendedTextMessage.text;
        } else if (isObj(msg.imageMessage)) {
          kind = 'image';
          if (typeof msg.imageMessage.caption === 'string') text = msg.imageMessage.caption;
        } else if (isObj(msg.audioMessage)) kind = 'audio';
        const ts = Number(m.messageTimestamp);
        const r: InboundMessage = {
          providerMessageId: String(m.key.id),
          externalUserId: jid.split('@')[0],
          kind,
          receivedAt: new Date(ts ? ts * 1000 : Date.now()),
          channelExternalId,
        };
        if (typeof m.pushName === 'string') r.externalUserName = m.pushName;
        if (text !== undefined) r.text = text;
        out.push(r);
      }
      return out;
    },

    async send(conn: ChannelConnection, msg: OutboundMessage): Promise<SendResult> {
      const { apiKey } = c();
      if (!apiKey || !base()) return { ok: false, retryable: false, errorCode: 'unauthorized', error: 'missing credentials' };
      let res: Response;
      try {
        res = await f()(`${base()}/message/sendText/${encodeURIComponent(conn.externalId)}`, {
          method: 'POST',
          headers: { apikey: apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ number: msg.to, text: msg.text }),
        });
      } catch (e) {
        return { ok: false, retryable: true, errorCode: 'provider_down', error: (e as Error).message };
      }
      const json: unknown = await res.json().catch(() => null);
      if (res.ok) {
        const id = isObj(json) && isObj(json.key) && json.key.id ? String(json.key.id) : undefined;
        return { ok: true, providerMessageId: id, retryable: false };
      }
      const error = `http ${res.status}`;
      if (res.status === 401 || res.status === 403) return { ok: false, retryable: false, errorCode: 'unauthorized', error };
      if (res.status === 429) return { ok: false, retryable: true, errorCode: 'rate_limited', error };
      if (res.status >= 500) return { ok: false, retryable: true, errorCode: 'provider_down', error };
      if (res.status === 400 || res.status === 404) return { ok: false, retryable: false, errorCode: 'invalid_recipient', error };
      return { ok: false, retryable: false, error };
    },

    async createInstance(tenantId) {
      const { apiKey, webhookSecret, publicUrl } = c();
      if (!apiKey || !base() || !webhookSecret || !publicUrl) throw new Error('evolution not configured');
      const instanceName = instanceNameFor(tenantId);
      const secret = instanceSecret(webhookSecret, instanceName);
      const res = await f()(`${base()}/instance/create`, {
        method: 'POST',
        headers: { apikey: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceName,
          qrcode: true,
          integration: 'WHATSAPP-BAILEYS',
          webhook: {
            url: `${publicUrl.replace(/\/+$/, '')}/api/webhooks/whatsapp-evolution`,
            byEvents: false,
            headers: { 'x-webhook-secret': secret },
            events: ['MESSAGES_UPSERT'],
          },
        }),
      });
      if (!res.ok) throw new Error(`evolution create failed: http ${res.status}`);
      const json: unknown = await res.json().catch(() => null);
      const qr = isObj(json) && isObj(json.qrcode) && typeof json.qrcode.base64 === 'string' ? json.qrcode.base64 : '';
      return { instanceName, qrBase64: qr };
    },

    async getInstanceStatus(instanceName) {
      const { apiKey } = c();
      if (!apiKey || !base()) throw new Error('evolution not configured');
      const res = await f()(`${base()}/instance/connectionState/${encodeURIComponent(instanceName)}`, {
        headers: { apikey: apiKey },
      });
      if (!res.ok) throw new Error(`evolution status failed: http ${res.status}`);
      const json: unknown = await res.json().catch(() => null);
      const state = isObj(json) && isObj(json.instance) ? json.instance.state : undefined;
      return state === 'open' ? 'open' : state === 'close' ? 'close' : 'connecting';
    },
  };
}

export const evolutionProvider = createEvolutionProvider();

import { cloudApiProvider } from './cloudApi';
import type { ChannelProvider } from './types';
import { after } from 'next/server';
import { drainOutbox } from '@/lib/outbox/drain';
import type { ProcessInboundFn } from '@/lib/inbound/processInbound';

export interface WebhookDeps {
  provider: ChannelProvider;
  processInbound: ProcessInboundFn;
  verifyToken: () => string | undefined;
  /** Runs after the response is sent: drains the outbox right away for a short reply time. */
  afterProcess?: () => void;
}

export function handleVerify(req: Request, deps: Pick<WebhookDeps, 'verifyToken'>): Response {
  const q = new URL(req.url).searchParams;
  const expected = deps.verifyToken();
  if (expected && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === expected) {
    return new Response(q.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('forbidden', { status: 403 });
}

export async function handleInbound(req: Request, deps: WebhookDeps): Promise<Response> {
  const raw = await req.text();
  if (!deps.provider.verifyWebhook(req.headers, raw)) {
    return new Response('invalid signature', { status: 401 });
  }
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response('bad request', { status: 400 }); }
  const messages = deps.provider.parseInbound(body);
  if (messages.length > 0) {
    try {
      await deps.processInbound(deps.provider.kind, messages);
      deps.afterProcess?.();
    } catch (e) {
      console.error('processInbound failed', (e as Error).message);
      return new Response('error', { status: 500 }); // let Meta retry; processing is idempotent
    }
  }
  return new Response('ok', { status: 200 });
}

export const defaultDeps = (processInbound: ProcessInboundFn): WebhookDeps => ({
  provider: cloudApiProvider,
  processInbound,
  verifyToken: () => process.env.META_VERIFY_TOKEN,
  afterProcess: () => after(async () => {
    try { await drainOutbox({ limit: 10 }); } catch { console.error('after drain failed'); }
  }),
});

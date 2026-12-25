import { after } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { decryptSecret } from '@/lib/crypto';
import { customerName, metaVerifyToken, parseMeta, validSignature } from '@/lib/channels/meta';
import { defaultEnqueueReply, processInboundWith } from '@/lib/inbound/processInbound';
import { drainOutbox } from '@/lib/outbox/drain';
import { sweepOutbox } from '@/lib/outbox/sweep';
import { logError } from '@/lib/observability/logger';

export const maxDuration = 60;
type Ctx = { params: Promise<{ appId: string }> };
const APP_ID = /^\d{5,30}$/;
const text = (body: string, status = 200) => new Response(body, { status });

export async function GET(req: Request, { params }: Ctx) {
  const { appId } = await params;
  const q = new URL(req.url).searchParams;
  if (!APP_ID.test(appId) || q.get('hub.mode') !== 'subscribe' || q.get('hub.verify_token') !== metaVerifyToken(appId)) return text('forbidden', 403);
  return text(q.get('hub.challenge') ?? '');
}

export async function POST(req: Request, { params }: Ctx) {
  const { appId } = await params;
  if (!APP_ID.test(appId)) return text('not found', 404);
  const raw = await req.text();
  if (raw.length > 1_000_000) return text('too large', 413);
  try {
    const { data, error } = await supabaseAdmin.from('channel_connections')
      .select('id, provider, external_id, credentials_enc, status').eq('app_id', appId).in('status', ['active', 'pending']);
    if (error) throw new Error('connection lookup failed');
    const conns = (data ?? []).map((c) => ({ rowId: c.id as string, status: c.status as string, provider: c.provider as string, id: c.external_id as string, keys: JSON.parse(decryptSecret(c.credentials_enc)) as Record<string, string> }));
    const header = req.headers.get('x-hub-signature-256');
    const signed = conns.filter((c) => validSignature(c.keys.appSecret, header, raw));
    if (!signed.length) return text('invalid signature', 401);
    sweepOutbox();

    let body: unknown;
    try { body = JSON.parse(raw); } catch { return text('bad request', 400); }
    const parsed = parseMeta(body);
    // Only for accounts linked through this very app: its owner cannot write into another shop.
    const mine = (id: string) => signed.find((c) => c.provider === parsed?.provider && c.id === id);
    const messages = parsed?.messages.filter((m) => mine(m.channelExternalId)) ?? [];
    const unmatched = conns.filter((c) => !signed.includes(c) && c.provider === parsed?.provider && parsed.messages.some((m) => m.channelExternalId === c.id));
    if (unmatched.length) await logError('api', new Error('meta signature mismatch for connection'), { route: '/api/webhooks/meta', meta: { appId, connectionIds: unmatched.map((c) => c.rowId).join(',') } });
    if (!parsed || !messages.length) return text('ok');

    // A signed message proves the manual step was done.
    for (const c of signed.filter((c) => c.status === 'pending' && messages.some((m) => m.channelExternalId === c.id))) {
      const up = await supabaseAdmin.from('channel_connections').update({ status: 'active', updated_at: new Date().toISOString() }).eq('id', c.rowId).eq('status', 'pending');
      if (up.error) throw new Error('connection activation failed');
    }

    await Promise.all(messages.map(async (m) => {
      if (!m.externalUserName) m.externalUserName = await customerName(parsed.provider, m.externalUserId, mine(m.channelExternalId)!.keys.accessToken);
    }));
    // Stored before we say ok, answered after: Meta stops waiting long before the assistant is done.
    const answers: (() => Promise<void>)[] = [];
    try {
      await processInboundWith(async (m) => { answers.push(() => defaultEnqueueReply(m)); })(parsed.provider, messages);
    } finally {
      // Also when storing stopped halfway: redelivery skips what is stored, so it is answered now or never.
      after(async () => {
        await Promise.all(answers.map((a) => a()));
        try { await drainOutbox({ limit: 10 }); } catch { console.error('after drain failed'); }
      });
    }
    return text('ok');
  } catch (e) {
    await logError('api', e, { route: '/api/webhooks/meta' });
    return text('error', 500); // Meta sends it again; storing is idempotent.
  }
}

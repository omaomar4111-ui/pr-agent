import { after } from 'next/server';
import { contactKind, ownWords, parseZernio, validZernioSignature, type ZernioEvent } from '@/lib/channels/zernio';
import { resolveChannelConnection, type ChannelConnection } from '@/lib/channels/resolveTenant';
import { defaultEnqueueReply, processInboundWith } from '@/lib/inbound/processInbound';
import { logError } from '@/lib/observability/logger';
import { drainOutbox } from '@/lib/outbox/drain';
import { sweepOutbox } from '@/lib/outbox/sweep';
import { supabaseAdmin } from '@/lib/supabaseClient';

export const maxDuration = 60;
const text = (body: string, status = 200) => new Response(body, { status });

/** The value, or an error that makes the event come again: a lost mute is worse than a repeat. */
function must<T>(r: { data: T; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`zernio webhook: ${what} failed`);
  return r.data;
}

/** The owner answered from the phone: the assistant stays out of that conversation until told otherwise. */
async function ownerReplied(e: ZernioEvent, conn: ChannelConnection): Promise<void> {
  if (e.fromPhone === false) return;
  const customer = must(await supabaseAdmin.from('customers').select('id').eq('tenant_id', conn.tenantId)
    .eq('platform_id', e.message.externalUserId).limit(1).maybeSingle(), 'customer lookup');
  if (!customer) return;
  const conv = must(await supabaseAdmin.from('conversations').select('id').eq('tenant_id', conn.tenantId).eq('customer_id', customer.id)
    .order('created_at', { ascending: false }).limit(1).maybeSingle(), 'conversation lookup');
  if (!conv) return;
  if (e.fromPhone === null) {
    // Not said who sent it: our own words are not the owner's.
    const ours = must(await supabaseAdmin.from('messages').select('content').eq('conversation_id', conv.id).eq('direction', 'outbound')
      .order('created_at', { ascending: false }).limit(10), 'recent replies');
    if (ownWords(e.provider, (ours ?? []).map((m) => m.content), e.message.text ?? '')) return;
  }
  must(await supabaseAdmin.from('conversations').update({ ai_enabled: false, needs_human: false }).eq('id', conv.id), 'mute');
  must(await supabaseAdmin.from('outbox').update({ status: 'dead', last_error: 'owner_replied' }).eq('conversation_id', conv.id).in('status', ['pending', 'retry']), 'cancel replies');
  const saved = await supabaseAdmin.from('messages').insert({
    conversation_id: conv.id, connection_id: conn.id, provider_message_id: e.message.providerMessageId,
    sender_type: 'system', kind: 'text', content: e.message.text ?? '', direction: 'outbound', status: 'sent',
  });
  if (saved.error && saved.error.code !== '23505') throw new Error('zernio webhook: owner message failed');
}

/**
 * WhatsApp numbers also carry the owner's private life. A person the owner already knew is marked and dropped:
 * nothing they write is stored, shown to staff or answered. It all stays on the owner's phone.
 */
async function mayHandle(e: ZernioEvent, conn: ChannelConnection): Promise<boolean> {
  if (e.provider !== 'cloud_api') return true;
  const row = must(await supabaseAdmin.from('channel_connections').select('reply_all').eq('id', conn.id).single(), 'connection lookup');
  if (row?.reply_all) return true;
  const who = { tenant_id: conn.tenantId, platform: 'whatsapp', platform_id: e.message.externalUserId };
  const saved = must(await supabaseAdmin.from('customers').select('contact_kind').match(who).maybeSingle(), 'contact lookup');
  if (saved?.contact_kind) return saved.contact_kind === 'new';
  const kind = await contactKind(who.platform_id, e.accountId, Number(conn.credentials.linkedAt));
  if (!kind) return false;
  must(await supabaseAdmin.from('customers').upsert({ ...who, contact_kind: kind }, { onConflict: 'tenant_id,platform,platform_id' }), 'contact save');
  return kind === 'new';
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 1_000_000) return text('too large', 413);
  if (!validZernioSignature(req.headers.get('x-zernio-signature'), raw)) return text('invalid signature', 401);
  try {
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return text('bad request', 400); }
    const e = parseZernio(body);
    if (!e) return text('ok');
    const conn = await resolveChannelConnection(e.provider, e.message.channelExternalId);
    if (!conn || conn.status !== 'active') return text('ok');
    if (e.type === 'sent') { await ownerReplied(e, conn); return text('ok'); }
    if (!(await mayHandle(e, conn))) return text('ok');

    sweepOutbox();
    const answers: (() => Promise<void>)[] = [];
    try {
      await processInboundWith(async (m) => { answers.push(() => defaultEnqueueReply(m)); })(e.provider, [e.message]);
    } finally {
      after(async () => {
        for (const a of answers) await a();
        try { await drainOutbox({ limit: 10 }); } catch { console.error('after drain failed'); }
      });
    }
    return text('ok');
  } catch (err) {
    await logError('api', err, { route: '/api/webhooks/zernio' });
    return text('error', 500); // Sent again; storing is idempotent.
  }
}

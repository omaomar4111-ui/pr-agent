import { supabaseAdmin } from '@/lib/supabaseClient';
import { resolveChannelConnection } from '@/lib/channels/resolveTenant';
import { isMessageSafe } from '@/lib/moderation';
import { generateReply } from '@/lib/ai/generateReply';
import { isOptOutText, applyOptOut } from '@/lib/outbox/optOut';
import { releaseCredits } from '@/lib/creditLedger';
import { recordActiveContact, type RecordActiveContact } from '@/lib/saas/contacts';
import type { InboundMessage, ProviderKind, ChannelConnection } from '@/lib/channels/types';

export type ProcessInboundResult = { accepted: number; duplicates: number; dropped: number };
export type ProcessInboundFn = (
  provider: ProviderKind,
  messages: InboundMessage[],
) => Promise<ProcessInboundResult>;

export type EnqueueReply = (args: {
  tenantId: string;
  conversationId: string;
  messageId: string;
}) => Promise<void>;

export interface InboundDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any;
  resolve: (provider: ProviderKind, externalId: string) => Promise<ChannelConnection | null>;
  enqueueReply: EnqueueReply;
  /** Marks the customer opted out and cancels their pending outbox rows. */
  optOut?: (customerId: string) => Promise<void>;
  /** Atomic monthly active-contact counter + plan limit (SQL record_active_contact). */
  recordContact: RecordActiveContact;
}

/** Default until generateReply (M1-T07) is wired in. Logs nothing sensitive. */
export const noopEnqueueReply: EnqueueReply = async () => {};

function fail(what: string, error: { message?: string; code?: string } | null): never {
  throw new Error(`processInbound ${what} failed${error?.code ? ` (${error.code})` : ''}`);
}

async function audit(deps: InboundDeps, provider: ProviderKind, m: InboundMessage, reason: string, tenantId?: string) {
  // No message text and no phone number: only ids needed to investigate.
  const { error } = await deps.client.from('audit_logs').insert({
    actor_role: 'system',
    action: 'inbound.dropped',
    resource_type: 'channel',
    metadata: { reason, provider, channel_external_id: m.channelExternalId, provider_message_id: m.providerMessageId, tenant_id: tenantId ?? null },
  });
  if (error) fail('audit', error);
}

const PLATFORM: Record<ProviderKind, string> = { web: 'web', cloud_api: 'whatsapp', evolution: 'whatsapp', messenger: 'facebook', instagram: 'instagram', tiktok: 'tiktok' };

export function createProcessInbound(deps: InboundDeps): ProcessInboundFn {
  return async (provider, messages) => {
    const result: ProcessInboundResult = { accepted: 0, duplicates: 0, dropped: 0 };
    for (const m of messages) {
      const conn = await deps.resolve(provider, m.channelExternalId);
      if (!conn) {
        await audit(deps, provider, m, 'unknown_channel');
        result.dropped++;
        continue;
      }
      if (m.text) { // captions too
        const safety = isMessageSafe(m.text);
        if (!safety.safe) {
          await audit(deps, provider, m, safety.reason ?? 'moderation', conn.tenantId);
          result.dropped++;
          continue;
        }
      }

      const cust = await deps.client
        .from('customers')
        .upsert(
          { tenant_id: conn.tenantId, platform: PLATFORM[provider], platform_id: m.externalUserId, ...(m.externalUserName ? { name: m.externalUserName } : {}) },
          { onConflict: 'tenant_id,platform,platform_id' },
        )
        .select('id')
        .single();
      if (cust.error || !cust.data) fail('customer upsert', cust.error);

      const contact = await deps.recordContact(conn.tenantId, cust.data.id);
      if (contact.status !== 'ok') {
        // New contact over the plan limit (or no subscription): not stored, not answered. Existing contacts never reach here.
        await audit(deps, provider, m, contact.status === 'limit_reached' ? 'contact_limit_reached' : contact.status, conn.tenantId);
        result.dropped++;
        continue;
      }

      const open = await deps.client
        .from('conversations')
        .select('id')
        .eq('tenant_id', conn.tenantId)
        .eq('customer_id', cust.data.id)
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (open.error) fail('conversation lookup', open.error);
      let conversationId: string | undefined = open.data?.id;
      if (!conversationId) {
        // Atomic: two first messages sent together must share one conversation.
        const created = await deps.client.rpc('open_conversation', {
          p_tenant_id: conn.tenantId, p_customer_id: cust.data.id, p_channel: provider,
        });
        if (created.error || !created.data) fail('conversation open', created.error);
        conversationId = created.data as string;
      }

      const ins = await deps.client
        .from('messages')
        .insert({
          conversation_id: conversationId,
          connection_id: conn.id,
          provider_message_id: m.providerMessageId,
          sender_type: 'customer',
          kind: m.kind,
          content: m.text ?? '',
          media_ref: m.mediaRef ?? null,
          metadata: { received_at: m.receivedAt.toISOString() },
        })
        .select('id')
        .single();
      if (ins.error) {
        if (ins.error.code === '23505') { result.duplicates++; continue; }
        fail('message insert', ins.error);
      }
      result.accepted++;

      const upd = await deps.client
        .from('conversations')
        .update({ last_message_at: new Date().toISOString(), ...(m.kind === 'text' || m.text ? {} : { needs_human: true }) })
        .eq('id', conversationId);
      if (upd.error) fail('conversation update', upd.error);

      // Stop words opt out of messaging channels only; the web chat never messages anyone first.
      if (provider !== 'web' && m.text && isOptOutText(m.text)) {
        const optOut = deps.optOut ?? ((id: string) => applyOptOut(deps.client, id, releaseCredits));
        await optOut(cust.data.id);
        continue; // a stop word is never answered
      }

      // A photo or voice note the channel described in words is answered too.
      if (m.text) {
        await deps.enqueueReply({ tenantId: conn.tenantId, conversationId, messageId: ins.data.id });
      }
    }
    return result;
  };
}

/** Default: run generateReply, but swallow failures (ids only in the log) so the stored inbound message is never lost. */
export const defaultEnqueueReply: EnqueueReply = async ({ conversationId, messageId }) => {
  try {
    await generateReply(conversationId, messageId);
  } catch {
    console.error('generateReply failed', { conversationId, messageId });
  }
};

export const processInboundWith = (enqueueReply: EnqueueReply): ProcessInboundFn =>
  createProcessInbound({ client: supabaseAdmin, resolve: resolveChannelConnection, enqueueReply, recordContact: recordActiveContact });

export const processInbound: ProcessInboundFn = (provider, messages) => processInboundWith(defaultEnqueueReply)(provider, messages);

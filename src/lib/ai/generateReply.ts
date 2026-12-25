import { supabaseAdmin } from '@/lib/supabaseClient';
import { reserveCredits, releaseCredits, type ReserveResult } from '@/lib/creditLedger';
import { buildSystemPrompt } from '@/lib/ai/buildSystemPrompt';
import { complete } from '@/lib/ai/complete';
import type { LlmFn } from '@/lib/ai/gemini';

export type GenerateReplyStatus = 'queued' | 'handoff' | 'no_credits' | 'skipped';
export type GenerateReplyFn = (conversationId: string, triggerMessageId: string) => Promise<{ status: GenerateReplyStatus }>;

/** Fixed message sent once when the AI cannot answer. */
export const HANDOFF_TEXT = 'ثواني يا فندم، هحوّلك لحد من الفريق يكمل معاك.';
const HANDOVER_MARKER = '[HANDOVER]';
const HISTORY_LIMIT = 10;

export interface GenerateReplyDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any;
  reserveCredits: (tenantId: string, amount: number, action: 'ai_reply', reservationId: string) => Promise<ReserveResult>;
  releaseCredits: (reservationId: string, reason: string) => Promise<void>;
  buildSystemPrompt: (tenantId: string) => Promise<string>;
  llm: LlmFn;
}

function fail(what: string): never {
  throw new Error(`generateReply ${what} failed`);
}

export function createGenerateReply(deps: GenerateReplyDeps): GenerateReplyFn {
  const enqueue = async (tenantId: string, conversationId: string, triggerId: string, content: string, kind: 'reply' | 'handoff') => {
    // One RPC = one transaction: outbound message + outbox row (+ needs_human for handoff).
    const { data, error } = await deps.client.rpc('enqueue_reply', {
      p_tenant_id: tenantId,
      p_conversation_id: conversationId,
      p_trigger_message_id: triggerId,
      p_content: content,
      p_kind: kind,
    });
    if (error) fail('enqueue_reply');
    const row = Array.isArray(data) ? data[0] : data;
    return !!row?.created;
  };

  return async (conversationId, triggerMessageId) => {
    const conv = await deps.client
      .from('conversations').select('id, tenant_id, ai_enabled, needs_human').eq('id', conversationId).maybeSingle();
    if (conv.error) fail('conversation lookup');
    if (!conv.data || conv.data.ai_enabled === false || conv.data.needs_human === true) return { status: 'skipped' };
    const tenantId = conv.data.tenant_id as string;

    const already = await deps.client
      .from('messages').select('id').eq('reply_to_message_id', triggerMessageId).limit(1).maybeSingle();
    if (already.error) fail('duplicate check');
    if (already.data) return { status: 'skipped' };

    const reservationId = `reply:${triggerMessageId}`;
    const reserved = await deps.reserveCredits(tenantId, 1, 'ai_reply', reservationId);
    if (!reserved.ok) {
      await enqueue(tenantId, conversationId, triggerMessageId, HANDOFF_TEXT, 'handoff');
      return { status: 'no_credits' };
    }

    let text: string;
    try {
      const hist = await deps.client
        .from('messages').select('sender_type, content').eq('conversation_id', conversationId)
        .order('created_at', { ascending: false }).limit(HISTORY_LIMIT);
      if (hist.error) fail('history');
      const history = ((hist.data ?? []) as Array<{ sender_type: string; content: string }>).reverse();
      const system = await deps.buildSystemPrompt(tenantId);
      text = (await deps.llm({ system, history })).trim();
      if (!text) throw new Error('empty reply');
    } catch {
      return handoff(tenantId, conversationId, triggerMessageId, reservationId, 'llm_failed');
    }
    if (text.includes(HANDOVER_MARKER)) {
      return handoff(tenantId, conversationId, triggerMessageId, reservationId, 'handover');
    }

    try {
      const created = await enqueue(tenantId, conversationId, triggerMessageId, text, 'reply');
      // created=false: another run already queued it; the reservation is idempotent so nothing is double charged.
      return { status: created ? 'queued' : 'skipped' };
    } catch (e) {
      await deps.releaseCredits(reservationId, 'enqueue_failed').catch(() => {});
      throw e;
    }
  };

  async function handoff(tenantId: string, conversationId: string, triggerId: string, reservationId: string, reason: string) {
    await deps.releaseCredits(reservationId, reason);
    await enqueue(tenantId, conversationId, triggerId, HANDOFF_TEXT, 'handoff');
    return { status: 'handoff' as const };
  }
}

/** Safe default used by processInbound: never throws, so an inbound message is never lost. Logs ids only. */
export const generateReply: GenerateReplyFn = (conversationId, triggerMessageId) =>
  createGenerateReply({
    client: supabaseAdmin, reserveCredits, releaseCredits, buildSystemPrompt, llm: complete,
  })(conversationId, triggerMessageId);

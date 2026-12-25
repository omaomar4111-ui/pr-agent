import { supabaseAdmin } from '@/lib/supabaseClient';
import { reserveCredits, releaseCredits, type ReserveResult } from '@/lib/creditLedger';
import { buildSystemPrompt } from '@/lib/ai/buildSystemPrompt';
import { complete } from '@/lib/ai/complete';
import type { LlmFn } from '@/lib/ai/gemini';
import { mailer } from '@/lib/mail';
import { getSiteUrl } from '@/lib/seo';
import { logError } from '@/lib/observability/logger';
import { buildOrder, ORDER_MARKER, parseOrderReply, type ChatOrder } from '@/lib/orders/chatOrder';
import type { ProductRow } from '@/lib/orders/pricing';

export type GenerateReplyStatus = 'queued' | 'handoff' | 'no_credits' | 'skipped';
export type GenerateReplyFn = (conversationId: string, triggerMessageId: string) => Promise<{ status: GenerateReplyStatus }>;

/** Sent when the assistant asks the team for help. It keeps answering the customer until staff take over. */
export const HANDOFF_TEXT = 'النقطة دي هسأل فيها الفريق وهيردوا عليك هنا. لو في أي سؤال تاني أنا معاك.';
/** Sent when the AI itself failed. */
export const RETRY_TEXT = 'معلش، الرسالة دي علّقت عندي. ابعتهالي تاني كده؟';
/** Sent when the confirmed order was saved. The merchant still confirms it. */
export const ORDER_TEXT = 'تمام يا فندم، سجلت طلبك. حد من الفريق هيراجعه ويأكده معاك هنا.';
const HANDOVER_MARKER = '[HANDOVER]';
const HISTORY_LIMIT = 10;

export interface GenerateReplyDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any;
  reserveCredits: (tenantId: string, amount: number, action: 'ai_reply', reservationId: string) => Promise<ReserveResult>;
  releaseCredits: (reservationId: string, reason: string) => Promise<void>;
  buildSystemPrompt: (tenantId: string) => Promise<string>;
  llm: LlmFn;
  /** Tells the merchant that a conversation started to need them. */
  notify?: (tenantId: string) => Promise<void>;
  saveOrder?: (tenantId: string, conversationId: string, triggerId: string, order: ChatOrder) => Promise<void>;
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
    if (!conv.data || conv.data.ai_enabled === false) return { status: 'skipped' };
    const tenantId = conv.data.tenant_id as string;
    const waiting = conv.data.needs_human === true;

    // Several quick messages: only the last one is answered, with all of them in the history.
    const superseded = async () => {
      const last = await deps.client
        .from('messages').select('id').eq('conversation_id', conversationId).eq('sender_type', 'customer')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (last.error) fail('latest message');
      return !!last.data && last.data.id !== triggerMessageId;
    };
    if (await superseded()) return { status: 'skipped' };

    const already = await deps.client
      .from('messages').select('id').eq('reply_to_message_id', triggerMessageId).limit(1).maybeSingle();
    if (already.error) fail('duplicate check');
    if (already.data) return { status: 'skipped' };

    const reservationId = `reply:${triggerMessageId}`;
    const reserved = await deps.reserveCredits(tenantId, 1, 'ai_reply', reservationId);
    if (!reserved.ok) {
      // Said once: without credits every next message would get the same sentence.
      if (!waiting) {
        await enqueue(tenantId, conversationId, triggerMessageId, HANDOFF_TEXT, 'handoff');
        await deps.notify?.(tenantId);
      }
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
      return handoff(tenantId, conversationId, triggerMessageId, reservationId, 'llm_failed', waiting, RETRY_TEXT);
    }
    if (await superseded()) {
      await deps.releaseCredits(reservationId, 'superseded');
      return { status: 'skipped' };
    }
    if (text.includes(ORDER_MARKER)) {
      const order = parseOrderReply(text);
      let saved = false;
      try {
        if (order && deps.saveOrder) { await deps.saveOrder(tenantId, conversationId, triggerMessageId, order); saved = true; }
        else await logError('order_unreadable', 'assistant order could not be read', { tenantId });
      } catch (e) {
        await logError('order_save_failed', e, { tenantId });
      }
      return handoff(tenantId, conversationId, triggerMessageId, reservationId, 'order', waiting, saved ? ORDER_TEXT : HANDOFF_TEXT);
    }
    if (text.includes(HANDOVER_MARKER)) {
      return handoff(tenantId, conversationId, triggerMessageId, reservationId, 'handover', waiting, text.replaceAll(HANDOVER_MARKER, '').trim() || HANDOFF_TEXT);
    }

    try {
      const created = await enqueue(tenantId, conversationId, triggerMessageId, text, 'reply');
      if (!created) {
        const now = await deps.client.from('conversations').select('ai_enabled').eq('id', conversationId).maybeSingle();
        // Staff took over while we were thinking: nothing was sent, so nothing is charged.
        if (now.data?.ai_enabled === false) await deps.releaseCredits(reservationId, 'staff_took_over');
      }
      // Otherwise created=false: another run already queued it; the reservation is idempotent so nothing is double charged.
      return { status: created ? 'queued' : 'skipped' };
    } catch (e) {
      await deps.releaseCredits(reservationId, 'enqueue_failed').catch(() => {});
      throw e;
    }
  };

  async function handoff(tenantId: string, conversationId: string, triggerId: string, reservationId: string, reason: string, waiting: boolean, content = HANDOFF_TEXT) {
    await deps.releaseCredits(reservationId, reason);
    const created = await enqueue(tenantId, conversationId, triggerId, content, 'handoff');
    if (created && !waiting) await deps.notify?.(tenantId);
    return { status: 'handoff' as const };
  }
}

/** The order takes the confirming message's id, so a retried message can never save it twice. */
async function saveOrder(tenantId: string, conversationId: string, triggerId: string, order: ChatOrder): Promise<void> {
  const products = await supabaseAdmin.from('products').select('id, name, price, in_stock, details').eq('tenant_id', tenantId);
  if (products.error) fail('order products');
  const { error } = await supabaseAdmin.from('orders').insert({
    id: triggerId, tenant_id: tenantId, conversation_id: conversationId, ...buildOrder(order, (products.data ?? []) as ProductRow[]),
  });
  if (error && error.code !== '23505') fail('order insert');
}

/** Email to the shop's owner. A failure is recorded and never stops the reply. */
async function notifyOwner(tenantId: string): Promise<void> {
  try {
    const owner = await supabaseAdmin.from('team_members').select('email')
      .eq('tenant_id', tenantId).eq('role', 'owner').eq('status', 'active').limit(1).maybeSingle();
    if (!owner.data?.email) return;
    await mailer()?.send({
      to: owner.data.email,
      subject: 'عميل محتاجك في الشات',
      text: `في عميل محتاج رد منك. افتح المحادثات: ${getSiteUrl()}/inbox\nالمساعد لسه بيرد عليه لحد ما تدخل.`,
    });
  } catch (e) {
    await logError('notify_failed', (e as { code?: string })?.code ?? 'mail', { tenantId });
  }
}

/** Safe default used by processInbound: never throws, so an inbound message is never lost. Logs ids only. */
export const generateReply: GenerateReplyFn = (conversationId, triggerMessageId) =>
  createGenerateReply({
    client: supabaseAdmin, reserveCredits, releaseCredits, buildSystemPrompt, llm: complete, saveOrder, notify: notifyOwner,
  })(conversationId, triggerMessageId);

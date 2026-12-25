import { supabaseAdmin } from '@/lib/supabaseClient';
import { defaultEnqueueReply } from '@/lib/inbound/processInbound';

type Claimed = { message_id: string; conversation_id: string; tenant_id: string };

/** Answers customer messages whose reply never happened (a crash or a timeout). Never throws. */
export async function sweepUnanswered(limit = 5): Promise<void> {
  try {
    const { data, error } = await supabaseAdmin.rpc('claim_unanswered', { p_limit: limit });
    if (error) throw error;
    for (const r of (data ?? []) as Claimed[]) {
      await defaultEnqueueReply({ tenantId: r.tenant_id, conversationId: r.conversation_id, messageId: r.message_id });
    }
  } catch {
    console.error('unanswered sweep failed');
  }
}

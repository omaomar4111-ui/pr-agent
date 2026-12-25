import { NextResponse } from 'next/server';
import { canReview, forbidden, invalidRequest, isUuid, readJson, sessionTenant, unauthorized } from '@/lib/apiAuth';
import { supabaseAdmin } from '@/lib/supabaseClient';

const DAYS = 30;

/** Quality of the assistant's replies over the last 30 days. */
export async function GET() {
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const count = (verdict: string) =>
    supabaseAdmin.from('reply_reviews').select('message_id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId).eq('verdict', verdict).gte('updated_at', since);
  const [good, bad] = await Promise.all([count('good'), count('bad')]);
  if (good.error || bad.error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
  return NextResponse.json({ success: true, good: good.count ?? 0, bad: bad.count ?? 0 });
}

/** One verdict per reply. The right answer, when given, is used by the assistant from the next reply. */
export async function POST(req: Request) {
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  if (!canReview(ctx)) return forbidden();
  const b = await readJson(req);
  const correction = typeof b?.correction === 'string' ? b.correction.trim() : '';
  if (!b || !isUuid(b.messageId) || !['good', 'bad'].includes(b.verdict) || correction.length > 1000) return invalidRequest();

  // The reply must be the assistant's, in this shop.
  const msg = await supabaseAdmin
    .from('messages').select('id, conversation_id, sender_type, reply_to_message_id, conversations!inner(tenant_id)')
    .eq('id', b.messageId).eq('conversations.tenant_id', ctx.tenantId).maybeSingle();
  if (msg.error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
  if (!msg.data || msg.data.sender_type !== 'agent') return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });

  const asked = msg.data.reply_to_message_id
    ? await supabaseAdmin.from('messages').select('content').eq('id', msg.data.reply_to_message_id).maybeSingle()
    : { data: null };
  const { error } = await supabaseAdmin.from('reply_reviews').upsert(
    {
      message_id: msg.data.id,
      tenant_id: ctx.tenantId,
      verdict: b.verdict,
      question: (asked.data?.content ?? '').slice(0, 500),
      correction: b.verdict === 'bad' ? correction : '',
      reviewed_by: ctx.userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'message_id' },
  );
  if (error) return NextResponse.json({ success: false, error: 'save_failed' }, { status: 500 });
  return NextResponse.json({ success: true });
}

import { NextRequest, NextResponse, after } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden, isUuid, canReview, canWrite } from '@/lib/apiAuth';
import { drainOutbox } from '@/lib/outbox/drain';

const MAX_TEXT = 4000;
const CLIENT_ID = /^[A-Za-z0-9-]{8,64}$/;
const REFUSED: Record<string, number> = { not_found: 404, opted_out: 409, no_channel: 409 };

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });

    const conv = await supabaseAdmin.from('conversations').select('id').eq('id', id).eq('tenant_id', ctx.tenantId).maybeSingle();
    if (conv.error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    if (!conv.data) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });

    const msgs = await supabaseAdmin
      .from('messages')
      .select('id, conversation_id, sender_type, direction, content, status, created_at')
      .eq('conversation_id', id)
      .order('created_at', { ascending: false })
      .limit(500);
    if (msgs.error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });

    const ob = await supabaseAdmin
      .from('outbox')
      .select('id, message_id, status')
      .eq('conversation_id', id)
      .eq('tenant_id', ctx.tenantId);
    const ids = (msgs.data ?? []).filter((m) => m.sender_type === 'agent').map((m) => m.id);
    const reviews = ids.length
      ? await supabaseAdmin.from('reply_reviews').select('message_id, verdict, correction').eq('tenant_id', ctx.tenantId).in('message_id', ids)
      : { data: [] };
    return NextResponse.json({ success: true, messages: [...(msgs.data ?? [])].reverse(), outbox: ob.data ?? [], reviews: reviews.data ?? [], canReview: canReview(ctx), canWrite: canWrite(ctx) });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

/** Manual staff reply. Queues through the outbox (drain sends it); never touches AI credits. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canWrite(ctx)) return forbidden();
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });

    const body = await req.json().catch(() => null);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const clientId = typeof body?.clientId === 'string' ? body.clientId : '';
    if (!text || text.length > MAX_TEXT || !CLIENT_ID.test(clientId)) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }

    const conv = await supabaseAdmin.from('conversations').select('id').eq('id', id).eq('tenant_id', ctx.tenantId).maybeSingle();
    if (conv.error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    if (!conv.data) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });

    const { data, error } = await supabaseAdmin.rpc('enqueue_manual_reply', {
      p_tenant_id: ctx.tenantId,
      p_conversation_id: id,
      p_content: text,
      p_client_id: clientId,
    });
    const row = (Array.isArray(data) ? data[0] : data) as { message_id?: string; result?: string } | null;
    if (error || !row?.result) return NextResponse.json({ success: false, error: 'enqueue_failed' }, { status: 500 });
    if (REFUSED[row.result]) return NextResponse.json({ success: false, error: row.result }, { status: REFUSED[row.result] });

    // Send right away; the cron drain picks it up if this fails.
    after(async () => {
      try { await drainOutbox({ limit: 10 }); } catch { console.error('after drain failed'); }
    });
    return NextResponse.json({ success: true, messageId: row.message_id });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

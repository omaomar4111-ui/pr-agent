import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden, canWrite } from '@/lib/apiAuth';

/**
 * Manual retry of a failed (dead) outbound message. Tenant comes from the session only.
 * This route never sends: it resets the outbox row to 'retry' so src/lib/outbox/drain.ts picks it up.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canWrite(ctx)) return forbidden();
    const { id } = await params;
    if (!id || typeof id !== 'string') return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });

    const { data, error } = await supabaseAdmin
      .from('outbox')
      .update({ status: 'retry', attempts: 0, last_error: null, next_attempt_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'dead')
      .or('last_error.is.null,last_error.neq.opted_out')
      .select('id, message_id');
    if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    if (!data || data.length === 0) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });

    const messageId = data[0].message_id;
    if (messageId) await supabaseAdmin.from('messages').update({ status: 'queued' }).eq('id', messageId);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

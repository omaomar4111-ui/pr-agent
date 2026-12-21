import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized } from '@/lib/apiAuth';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const { id } = await params;

    const conv = await supabaseAdmin.from('conversations').select('id').eq('id', id).eq('tenant_id', ctx.tenantId).maybeSingle();
    if (conv.error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    if (!conv.data) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });

    const msgs = await supabaseAdmin
      .from('messages')
      .select('id, conversation_id, sender_type, direction, content, status, created_at')
      .eq('conversation_id', id)
      .order('created_at', { ascending: true })
      .limit(500);
    if (msgs.error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });

    const ob = await supabaseAdmin
      .from('outbox')
      .select('id, message_id, status')
      .eq('conversation_id', id)
      .eq('tenant_id', ctx.tenantId);
    return NextResponse.json({ success: true, messages: msgs.data ?? [], outbox: ob.data ?? [] });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

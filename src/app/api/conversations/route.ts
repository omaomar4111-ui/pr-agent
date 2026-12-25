import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sweepOutbox } from '@/lib/outbox/sweep';
import { sessionTenant, unauthorized, forbidden, canWrite } from '@/lib/apiAuth';

const STATUS_OUT: Record<string, 'open' | 'pending' | 'resolved'> = {
  open: 'open',
  pending_payment: 'pending',
  escalated: 'pending',
  closed: 'resolved',
};
const STATUS_IN: Record<string, string> = { open: 'open', pending: 'pending_payment', resolved: 'closed' };

type Row = {
  id: string;
  channel: string;
  status: string;
  unread_count: number | null;
  ai_enabled: boolean | null;
  needs_human: boolean | null;
  last_message_at: string | null;
  customers?: { name?: string | null; phone?: string | null } | null;
};

export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    sweepOutbox();

    const { data, error } = await supabaseAdmin
      .from('conversations')
      .select('id, channel, status, unread_count, ai_enabled, needs_human, last_message_at, customers(name, phone)')
      .eq('tenant_id', ctx.tenantId)
      .order('last_message_at', { ascending: false })
      .limit(200);
    if (error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });

    const rows = (data ?? []) as unknown as Row[];
    const ids = rows.map((r) => r.id);
    const lastByConv = new Map<string, string>();
    if (ids.length) {
      const { data: msgs } = await supabaseAdmin
        .from('messages')
        .select('conversation_id, content, created_at')
        .in('conversation_id', ids)
        .order('created_at', { ascending: false })
        .limit(1000);
      for (const m of msgs ?? []) if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m.content);
    }

    const conversations = rows.map((r) => ({
      id: r.id,
      customerName: r.customers?.name || '',
      phone: r.customers?.phone || '',
      channel: r.channel,
      lastMessage: lastByConv.get(r.id) ?? '',
      time: r.last_message_at ? new Date(r.last_message_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '',
      unread: (r.unread_count ?? 0) > 0,
      status: STATUS_OUT[r.status] ?? 'open',
      // The assistant keeps answering a customer who needs the team, until staff take the conversation.
      assignedTo: r.ai_enabled === false ? 'human_agent' : 'ai_bot',
      needsHuman: r.ai_enabled !== false && !!r.needs_human,
    }));
    return NextResponse.json({ success: true, conversations });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canWrite(ctx)) return forbidden();

    const { id, assignedTo, status } = await req.json();
    if (!id || typeof id !== 'string') return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });

    const update: Record<string, unknown> = {};
    if (assignedTo === 'ai_bot' || assignedTo === 'human_agent') {
      update.ai_enabled = assignedTo === 'ai_bot';
      update.needs_human = assignedTo === 'human_agent';
    }
    if (status !== undefined) {
      if (!STATUS_IN[status]) return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
      update.status = STATUS_IN[status];
    }
    if (Object.keys(update).length === 0) return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });

    const { data, error } = await supabaseAdmin
      .from('conversations')
      .update(update)
      .eq('id', id)
      .eq('tenant_id', ctx.tenantId)
      .select('id');
    if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    if (!data || data.length === 0) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

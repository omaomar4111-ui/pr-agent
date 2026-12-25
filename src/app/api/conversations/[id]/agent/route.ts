import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { AGENTS } from '@/data/agents';
import { sessionTenant, unauthorized, forbidden, canWrite } from '@/lib/apiAuth';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canWrite(ctx)) return forbidden();

    const { id: conversationId } = await params;
    const { agent_id } = await req.json();
    if (!agent_id) return NextResponse.json({ error: 'agent_id is required' }, { status: 400 });

    const targetAgent = AGENTS.find((a) => a.id === agent_id);
    if (!targetAgent) return NextResponse.json({ error: `Invalid agent_id: ${agent_id}` }, { status: 400 });

    const { data, error } = await supabaseAdmin
      .from('conversations')
      .update({ active_agent_id: agent_id })
      .eq('id', conversationId)
      .eq('tenant_id', ctx.tenantId)
      .select('id');
    if (error) return NextResponse.json({ error: 'update_failed' }, { status: 500 });
    if (!data || data.length === 0) return NextResponse.json({ error: 'not_found' }, { status: 404 });

    return NextResponse.json({
      success: true,
      message: `تم تحويل المحادثة إلى ${targetAgent.name} (${targetAgent.role}) بنجاح`,
      conversationId,
      agent: targetAgent,
    });
  } catch {
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}

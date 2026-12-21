import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden } from '@/lib/apiAuth';

export interface BroadcastPayload {
  campaignName: string;
  channel: 'whatsapp' | 'sms';
  targetAudience: 'abandoned_carts' | 'all_customers' | 'vip_customers';
  messageTemplate: string;
}

async function audienceSize(tenantId: string, audience: string): Promise<number | null> {
  if (audience === 'abandoned_carts') {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('customer_id')
      .eq('tenant_id', tenantId)
      .in('status', ['new', 'pending_payment']);
    if (error) return null;
    return new Set((data ?? []).map((r) => r.customer_id).filter(Boolean)).size;
  }
  const { count, error } = await supabaseAdmin
    .from('customers')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId);
  return error ? null : count ?? 0;
}

/**
 * Real audience size for the signed-in tenant. Sending campaigns is not built yet (it must go through
 * the outbox, M3), so this answers 501 instead of pretending messages were queued.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role === 'viewer') return forbidden();

    const { campaignName, targetAudience = 'abandoned_carts', messageTemplate }: BroadcastPayload = await req.json();
    if (!campaignName || !messageTemplate) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    const audience = await audienceSize(ctx.tenantId, targetAudience);
    if (audience === null) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    return NextResponse.json(
      { success: false, error: 'not_implemented', feature: 'broadcast_send', audienceSize: audience },
      { status: 501 }
    );
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

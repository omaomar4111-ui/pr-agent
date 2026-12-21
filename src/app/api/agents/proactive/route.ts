import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden, notImplemented } from '@/lib/apiAuth';
import { readTenantSettings, patchTenantSettings } from '@/lib/tenantSettings';

export interface ProactiveTrigger {
  id: string;
  type: 'abandoned_cart' | 'pending_instapay' | 'post_purchase_review' | 'restock_alert';
  title: string;
  status: 'active' | 'paused';
  targetChannel: 'whatsapp';
  delayMinutes: number;
  aiTone: 'friendly' | 'urgent' | 'luxury' | 'supportive';
  systemPrompt: string;
  stats: { triggeredCount: number; recoveredRevenue: number; conversionRate: string };
}

async function triggersOf(tenantId: string): Promise<ProactiveTrigger[]> {
  const s = await readTenantSettings(tenantId);
  return Array.isArray(s.proactive_triggers) ? (s.proactive_triggers as ProactiveTrigger[]) : [];
}

/** Triggers come from tenants.settings.proactive_triggers; leads are the tenant's real unpaid orders. */
export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const triggers = await triggersOf(ctx.tenantId);

    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('id, status, total_amount, created_at, customers(name, phone)')
      .eq('tenant_id', ctx.tenantId)
      .in('status', ['new', 'pending_payment'])
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });

    const pendingLeads = (data ?? []).map((o) => {
      const c = (o as unknown as { customers?: { name?: string; phone?: string } | null }).customers;
      return {
        id: o.id,
        customerName: c?.name || '',
        phone: c?.phone || '',
        channel: 'whatsapp',
        triggerType: o.status === 'pending_payment' ? 'pending_instapay' : 'abandoned_cart',
        lastActionTime: new Date(o.created_at).toLocaleString('ar-EG'),
        cartItem: '',
        cartValue: Number(o.total_amount) || 0,
        suggestedMessage: '',
      };
    });

    return NextResponse.json({
      success: true,
      triggers,
      pendingLeads,
      summary: {
        activeTriggers: triggers.filter((t) => t.status === 'active').length,
        totalRecoveredRevenue: triggers.reduce((a, t) => a + (t.stats?.recoveredRevenue || 0), 0),
        readyToSendLeads: pendingLeads.length,
        engineStatus: 'manual',
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role === 'viewer') return forbidden();

    const { action, triggerId } = await req.json();
    if (action === 'toggle') {
      const triggers = await triggersOf(ctx.tenantId);
      if (!triggers.some((t) => t.id === triggerId)) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
      const next = triggers.map((t) => (t.id === triggerId ? { ...t, status: t.status === 'active' ? 'paused' : 'active' } : t));
      const ok = await patchTenantSettings(ctx.tenantId, { proactive_triggers: next });
      if (!ok) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
      return NextResponse.json({ success: true, triggers: next });
    }
    // Sending goes through the outbox worker (M3); never faked here.
    if (action === 'fire_lead' || action === 'fire_all_pending') return notImplemented('proactive_send');
    return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

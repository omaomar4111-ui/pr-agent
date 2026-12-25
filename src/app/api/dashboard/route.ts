import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized } from '@/lib/apiAuth';

type OrderRow = {
  id: string;
  status: string | null;
  total_amount: number | string | null;
  payment_method: string | null;
  items: unknown;
  created_at: string;
  customer_name?: string | null;
  phone?: string | null;
  address?: string | null;
  conversation_id?: string | null;
  product?: string | null;
  quantity?: number | null;
  customers?: { name?: string | null; phone?: string | null } | null;
};

function itemsSummary(items: unknown): string {
  if (!Array.isArray(items)) return '';
  return items
    .map((i) => {
      const it = (i ?? {}) as { name?: string; qty?: number; quantity?: number };
      return it.name ? `${it.name} × ${it.qty ?? it.quantity ?? 1}` : '';
    })
    .filter(Boolean)
    .join('، ');
}

export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const tenantId = ctx.tenantId;

    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('id, status, total_amount, payment_method, items, created_at, customer_name, phone, address, conversation_id, product, quantity, customers(name, phone)')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    const orders = (data ?? []) as unknown as OrderRow[];

    const { count: activeConversations } = await supabaseAdmin
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .neq('status', 'closed');

    const { count: needsHuman } = await supabaseAdmin
      .from('conversations')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('needs_human', true)
      .eq('ai_enabled', true);

    const { data: connections } = await supabaseAdmin
      .from('channel_connections')
      .select('provider, status')
      .eq('tenant_id', tenantId);

    const { data: tenant } = await supabaseAdmin.from('tenants').select('slug').eq('id', tenantId).maybeSingle();

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    // A new chat order is not a sale until the merchant confirms it.
    const sold = orders.filter((o) => ['confirmed', 'verified', 'dispatched', 'delivered'].includes(o.status ?? ''));
    const sum = (rows: OrderRow[]) => rows.reduce((a, o) => a + (Number(o.total_amount) || 0), 0);
    const pending = orders.filter((o) => o.status === 'pending_payment' || o.status === 'pending' || o.status === 'new' || o.status === 'needs_review');
    const instapayPending = orders.filter((o) => o.status === 'pending_payment' && o.payment_method === 'INSTAPAY');

    const toCard = (o: OrderRow) => ({
      id: o.id,
      // What the customer said in the chat beats the visitor record ("زائر الموقع").
      customer: o.customer_name || o.customers?.name || '',
      phone: o.phone || o.customers?.phone || '',
      details: o.address ?? '',
      conversationId: o.conversation_id ?? null,
      items: itemsSummary(o.items) || (o.product ? `${o.product} × ${o.quantity ?? 1}` : ''),
      total: Number(o.total_amount) || 0,
      status: o.status || 'new',
      paymentMethod: o.payment_method || 'COD',
      channel: '',
      date: new Date(o.created_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }),
    });

    return NextResponse.json({
      success: true,
      slug: (tenant?.slug as string | undefined) ?? null,
      stats: {
        todayRevenue: sum(sold.filter((o) => new Date(o.created_at).getTime() >= startOfDay)),
        monthlyRevenue: sum(sold.filter((o) => new Date(o.created_at).getTime() >= startOfMonth)),
        totalOrders: orders.length,
        pendingOrders: pending.length,
        instapayPending: instapayPending.length,
        needsHuman: needsHuman ?? 0,
        activeConversations: activeConversations ?? 0,
      },
      recentOrders: orders.slice(0, 10).map(toCard),
      pendingInstaPay: instapayPending.slice(0, 10).map((o) => ({
        id: o.id,
        customer: o.customers?.name || o.customer_name || '',
        amount: Number(o.total_amount) || 0,
        orderId: o.id,
        refNumber: '',
        time: new Date(o.created_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }),
      })),
      channels: (connections ?? []).map((c) => ({ name: c.provider, status: c.status, active: c.status === 'active', conversations: 0 })),
    });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

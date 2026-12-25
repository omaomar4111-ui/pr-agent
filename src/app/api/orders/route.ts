import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { isUuid, readJson, canWrite } from '@/lib/apiAuth';
import { requireTenant } from '@/lib/auth/requireTenant';

const ALLOWED_STATUS = ['new', 'pending', 'pending_payment', 'needs_review', 'confirmed', 'verified', 'dispatched', 'delivered', 'cancelled'];

export async function GET() {
  try {
    const ctx = await requireTenant();
    if (!ctx) return NextResponse.json({ success: false, error: 'unauthorized' }, { status: 401 });

    const { data: orders, error } = await supabaseAdmin
      .from('orders')
      .select('*, customers(name, phone, governorate, city_area)')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    return NextResponse.json({ success: true, orders: orders ?? [] });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireTenant();
    if (!ctx) return NextResponse.json({ success: false, error: 'unauthorized' }, { status: 401 });
    if (!canWrite(ctx)) return NextResponse.json({ success: false, error: 'forbidden' }, { status: 403 });

    const { orderId, stage, status } = (await readJson(req)) ?? {};
    const newStatus = stage || status;
    if (!isUuid(orderId) || !ALLOWED_STATUS.includes(newStatus)) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    const { data, error } = await supabaseAdmin
      .from('orders')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .eq('tenant_id', ctx.tenantId)
      .select('id');
    if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    if (!data || data.length === 0) return NextResponse.json({ success: false, error: 'order_not_found' }, { status: 404 });
    return NextResponse.json({ success: true, orderId, updatedStage: newStatus });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

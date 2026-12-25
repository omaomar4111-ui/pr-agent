import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { instagramEnabled } from '@/lib/features';
import { sessionTenant, unauthorized, forbidden, notImplemented } from '@/lib/apiAuth';

/** Lists the signed-in tenant's real channel connections (no credentials returned). */
export async function GET(req: NextRequest) {
  try {
    const channel = new URL(req.url).searchParams.get('channel') || 'whatsapp';
    if (channel === 'meta' && !instagramEnabled()) return NextResponse.json({ error: 'not_found' }, { status: 404 });

    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const { data, error } = await supabaseAdmin
      .from('channel_connections')
      .select('id, provider, label, status, created_at')
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'active');
    if (error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    return NextResponse.json({ success: true, channel, connections: data ?? [] });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

/** Disconnect is real; connecting is done through the Cloud API / Evolution flows (no simulated connect here). */
export async function POST(req: NextRequest) {
  try {
    const { channel, action, connectionId } = await req.json();
    if (channel === 'meta' && !instagramEnabled()) return NextResponse.json({ error: 'not_found' }, { status: 404 });

    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();

    if (action === 'disconnect' && typeof connectionId === 'string') {
      const { data, error } = await supabaseAdmin
        .from('channel_connections')
        .update({ status: 'disconnected', updated_at: new Date().toISOString() })
        .eq('id', connectionId)
        .eq('tenant_id', ctx.tenantId)
        .select('id');
      if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
      if (!data || data.length === 0) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
      return NextResponse.json({ success: true, status: 'disconnected' });
    }
    return notImplemented('channel_connect');
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

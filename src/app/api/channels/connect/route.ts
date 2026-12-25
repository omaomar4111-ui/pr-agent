import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { instagramEnabled } from '@/lib/features';
import { sessionTenant, unauthorized, forbidden, notImplemented, isUuid } from '@/lib/apiAuth';
import { isMetaKind, metaVerifyToken } from '@/lib/channels/meta';
import { PREFIX, zernio, ZernioError } from '@/lib/channels/zernio';
import { getSiteUrl } from '@/lib/seo';

/** Lists the signed-in tenant's real channel connections (no credentials returned). */
export async function GET(req: NextRequest) {
  try {
    const channel = new URL(req.url).searchParams.get('channel') || 'whatsapp';
    if (channel === 'meta' && !instagramEnabled()) return NextResponse.json({ error: 'not_found' }, { status: 404 });

    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const { data, error } = await supabaseAdmin
      .from('channel_connections')
      .select('id, provider, label, status, created_at, app_id')
      .eq('tenant_id', ctx.tenantId)
      .neq('status', 'disconnected');
    if (error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    const manages = ctx.role === 'owner' || ctx.role === 'admin';
    // Columns are picked one by one: stored keys never leave the server.
    const connections = (data ?? []).map((c) => ({
      id: c.id, provider: c.provider, label: c.label, status: c.status, created_at: c.created_at,
      ...(c.status === 'pending' && c.app_id && isMetaKind(c.provider)
        ? { callback: `${getSiteUrl()}/api/webhooks/meta/${c.app_id}`, ...(manages ? { verifyToken: metaVerifyToken(c.app_id) } : {}) }
        : {}),
    }));
    return NextResponse.json({ success: true, channel, connections });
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
      // At the linking service first: if that fails the account still counts and could come back by itself.
      const row = isUuid(connectionId) ? await supabaseAdmin.from('channel_connections').select('external_id').eq('id', connectionId).eq('tenant_id', ctx.tenantId).maybeSingle() : null;
      const external = String(row?.data?.external_id ?? '');
      if (external.startsWith(PREFIX)) {
        try {
          await zernio(`/accounts/${encodeURIComponent(external.slice(PREFIX.length))}`, { method: 'DELETE' });
        } catch (e) {
          if (!(e instanceof ZernioError && e.status === 404)) return NextResponse.json({ success: false, error: 'unlink_failed' }, { status: 502 });
        }
      }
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

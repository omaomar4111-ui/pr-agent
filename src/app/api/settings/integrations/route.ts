import { NextResponse } from 'next/server';
import { sessionTenant, unauthorized, forbidden } from '@/lib/apiAuth';
import { readTenantSettings, patchTenantSettings } from '@/lib/tenantSettings';
import { instagramEnabled } from '@/lib/features';

export async function PATCH(request: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();

    const { whatsapp, instagram, chatwoot } = await request.json();
    const existing = await readTenantSettings(ctx.tenantId);
    const integrations = {
      ...((existing.integrations as Record<string, unknown> | undefined) ?? {}),
      ...(whatsapp ? { whatsapp } : {}),
      ...(instagramEnabled() && instagram ? { instagram } : {}),
      ...(chatwoot ? { chatwoot } : {}),
      updatedAt: new Date().toISOString(),
    };
    const ok = await patchTenantSettings(ctx.tenantId, { integrations });
    if (!ok) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    return NextResponse.json({ success: true, message: 'تم حفظ مفاتيح التكامل بنجاح' });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

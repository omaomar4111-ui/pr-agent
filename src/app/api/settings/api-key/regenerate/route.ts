import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { sessionTenant, unauthorized, forbidden } from '@/lib/apiAuth';
import { patchTenantSettings } from '@/lib/tenantSettings';

export async function POST() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();

    const newApiKey = `pr_live_${randomBytes(24).toString('hex')}`;
    const ok = await patchTenantSettings(ctx.tenantId, { api_key: newApiKey, api_key_updated_at: new Date().toISOString() });
    if (!ok) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    return NextResponse.json({
      success: true,
      apiKey: newApiKey,
      maskedKey: `${newApiKey.slice(0, 10)}************************${newApiKey.slice(-4)}`,
    });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

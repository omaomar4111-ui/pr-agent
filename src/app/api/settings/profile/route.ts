import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden } from '@/lib/apiAuth';
import { patchTenantSettings } from '@/lib/tenantSettings';

export async function PATCH(request: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();

    const { name, email, phone, avatarUrl } = await request.json();
    const ok = await patchTenantSettings(ctx.tenantId, {
      profile: { name, email, phone, avatarUrl, updatedAt: new Date().toISOString() },
    });
    if (!ok) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    if (typeof name === 'string' && name.trim()) {
      const { error } = await supabaseAdmin.from('tenants').update({ name: name.trim() }).eq('id', ctx.tenantId);
      if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    }
    return NextResponse.json({ success: true, message: 'تم تحديث الملف الشخصي بنجاح', profile: { name, email, phone, avatarUrl } });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden, cleanText, invalidRequest, readJson } from '@/lib/apiAuth';
import { patchTenantSettings, readTenantSettings } from '@/lib/tenantSettings';

export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const { data, error } = await supabaseAdmin.from('tenants').select('name, slug').eq('id', ctx.tenantId).maybeSingle();
    if (error || !data) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    const profile = ((await readTenantSettings(ctx.tenantId)).profile ?? {}) as { phone?: string };
    return NextResponse.json({ success: true, profile: { name: data.name ?? '', phone: profile.phone ?? '', email: ctx.email }, slug: data.slug });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();

    const body = await readJson(request);
    if (!body || (body.name !== undefined && !cleanText(body.name, 200))) return invalidRequest();
    const { name, email, phone, avatarUrl } = body;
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

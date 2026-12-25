import { normalizeEmail } from '@/lib/auth/signup';
import { mailer } from '@/lib/mail';
import { getSiteUrl } from '@/lib/seo';
import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden, invalidRequest, readJson } from '@/lib/apiAuth';
import type { TenantContext } from '@/lib/auth/getTenantContext';

const ROLES = ['owner', 'admin', 'agent', 'reviewer', 'viewer'];
const canManage = (ctx: TenantContext) => ctx.role === 'owner' || ctx.role === 'admin';

export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const { data, error } = await supabaseAdmin
      .from('team_members')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
    return NextResponse.json({ success: true, members: data ?? [], me: { email: ctx.email, role: ctx.role } });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canManage(ctx)) return forbidden();

    const limited = await rateLimit(request, { route: 'team.invite', subject: ctx.tenantId, max: 20, windowSeconds: 86_400, failMode: 'closed' });
    if (limited) return limited;
    const body = await readJson(request);
    const email = normalizeEmail(body?.email);
    const targetRole = body?.role || 'agent';
    if (!email || !ROLES.includes(targetRole)) return invalidRequest();
    if (targetRole === 'owner' && ctx.role !== 'owner') return forbidden();

    const { data, error } = await supabaseAdmin
      .from('team_members')
      .insert({ tenant_id: ctx.tenantId, email, role: targetRole, status: 'pending' })
      .select()
      .single();
    if (error?.code === '23505') return NextResponse.json({ success: false, error: 'already_added' }, { status: 409 });
    if (error || !data) return NextResponse.json({ success: false, error: 'insert_failed' }, { status: 500 });
    // The invite works without the email: signing in with this address is what joins the team.
    let mailed = false;
    try {
      const { data: shop } = await supabaseAdmin.from('tenants').select('name').eq('id', ctx.tenantId).maybeSingle();
      const gmail = mailer();
      await gmail?.send({
        to: email,
        subject: 'اتضفت لفريق على PR Agent',
        text: `${shop?.name ?? 'محل'} ضافك لفريقه على PR Agent.\nادخل بالإيميل ده من هنا، وهيوصلك كود دخول: ${getSiteUrl()}/login`,
      });
      mailed = !!gmail;
    } catch { /* reported to the merchant as not mailed */ }
    return NextResponse.json({ success: true, member: data, mailed });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

async function activeOwnerCount(tenantId: string): Promise<number | null> {
  const { count, error } = await supabaseAdmin
    .from('team_members')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('role', 'owner')
    .eq('status', 'active');
  return error ? null : count ?? 0;
}

/** Last-owner protection: the only active owner can neither be demoted nor removed. */
export async function PATCH(request: NextRequest) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canManage(ctx)) return forbidden();

    const { memberId, newRole } = await request.json();
    if (!memberId || !ROLES.includes(newRole)) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    const { data: member } = await supabaseAdmin
      .from('team_members')
      .select('id, role')
      .eq('id', memberId)
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();
    if (!member) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
    if ((member.role === 'owner' || newRole === 'owner') && ctx.role !== 'owner') return forbidden();

    if (member.role === 'owner' && newRole !== 'owner') {
      const n = await activeOwnerCount(ctx.tenantId);
      if (n === null) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
      if (n <= 1) return NextResponse.json({ success: false, error: 'LAST_OWNER_PROTECTION' }, { status: 409 });
    }
    const { data: updated, error } = await supabaseAdmin
      .from('team_members')
      .update({ role: newRole })
      .eq('id', memberId)
      .eq('tenant_id', ctx.tenantId)
      .select()
      .single();
    if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    return NextResponse.json({ success: true, member: updated });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canManage(ctx)) return forbidden();

    const memberId = new URL(request.url).searchParams.get('memberId');
    if (!memberId) return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });

    const { data: member } = await supabaseAdmin
      .from('team_members')
      .select('id, role')
      .eq('id', memberId)
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();
    if (!member) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
    if (member.role === 'owner') {
      if (ctx.role !== 'owner') return forbidden();
      const n = await activeOwnerCount(ctx.tenantId);
      if (n === null) return NextResponse.json({ success: false, error: 'query_failed' }, { status: 500 });
      if (n <= 1) return NextResponse.json({ success: false, error: 'LAST_OWNER_PROTECTION' }, { status: 409 });
    }
    const { error } = await supabaseAdmin.from('team_members').delete().eq('id', memberId).eq('tenant_id', ctx.tenantId);
    if (error) return NextResponse.json({ success: false, error: 'delete_failed' }, { status: 500 });
    return NextResponse.json({ success: true, message: 'تم إزالة العضو بنجاح' });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

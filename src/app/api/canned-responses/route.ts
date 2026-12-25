import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { sessionTenant, unauthorized, forbidden, canWrite } from '@/lib/apiAuth';
import { readTenantSettings, patchTenantSettings } from '@/lib/tenantSettings';

export interface CannedResponseItem {
  id: string;
  shortCode: string;
  content: string;
  category: string;
}

// Stored per tenant in tenants.settings.canned_responses (no hard-coded samples).
export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    const settings = await readTenantSettings(ctx.tenantId);
    const list = Array.isArray(settings.canned_responses) ? (settings.canned_responses as CannedResponseItem[]) : [];
    return NextResponse.json({ success: true, cannedResponses: list });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canWrite(ctx)) return forbidden();

    const { shortCode, content, category = 'عام' } = await req.json();
    if (typeof shortCode !== 'string' || typeof content !== 'string' || !shortCode.trim() || !content.trim()) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    const item: CannedResponseItem = {
      id: randomUUID(),
      shortCode: shortCode.startsWith('/') ? shortCode : `/${shortCode}`,
      content,
      category: typeof category === 'string' ? category : 'عام',
    };
    const settings = await readTenantSettings(ctx.tenantId);
    const list = Array.isArray(settings.canned_responses) ? (settings.canned_responses as CannedResponseItem[]) : [];
    const ok = await patchTenantSettings(ctx.tenantId, { canned_responses: [item, ...list] });
    if (!ok) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    return NextResponse.json({ success: true, cannedResponse: item });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden, canWrite } from '@/lib/apiAuth';
import { readTenantSettings } from '@/lib/tenantSettings';

export interface MacroItem {
  id: string;
  name: string;
  description: string;
  actions: {
    addTag?: string;
    changeStatus?: 'open' | 'pending' | 'resolved';
    assignAgent?: string;
    sendReply?: string;
  };
}

const STATUS_IN: Record<string, string> = { open: 'open', pending: 'pending_payment', resolved: 'closed' };

async function tenantMacros(tenantId: string): Promise<MacroItem[]> {
  const settings = await readTenantSettings(tenantId);
  return Array.isArray(settings.macros) ? (settings.macros as MacroItem[]) : [];
}

// Macros are defined per tenant in tenants.settings.macros (no hard-coded samples).
export async function GET() {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    return NextResponse.json({ success: true, macros: await tenantMacros(ctx.tenantId) });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (!canWrite(ctx)) return forbidden();

    const { macroId, conversationId } = await req.json();
    const macro = (await tenantMacros(ctx.tenantId)).find((m) => m.id === macroId);
    if (!macro) return NextResponse.json({ success: false, error: 'macro_not_found' }, { status: 404 });

    if (macro.actions.changeStatus && conversationId) {
      const status = STATUS_IN[macro.actions.changeStatus];
      if (status) {
        const { data, error } = await supabaseAdmin
          .from('conversations')
          .update({ status })
          .eq('id', conversationId)
          .eq('tenant_id', ctx.tenantId)
          .select('id');
        if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
        if (!data || data.length === 0) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
      }
    }
    return NextResponse.json({ success: true, executedMacro: macro.name, appliedActions: macro.actions });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

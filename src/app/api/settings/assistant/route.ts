import { after, NextResponse } from 'next/server';
import { INDUSTRY_KEYS, industryValue, MAX_CUSTOM_INDUSTRY, readIndustry } from '@/lib/ai/industryPacks';
import { composeRules, isTone, parseRules } from '@/lib/ai/tone';
import { forbidden, invalidRequest, readJson, sessionTenant, unauthorized } from '@/lib/apiAuth';
import { learnTrade } from '@/lib/catalog/store';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { ensureWebConnection } from '@/lib/web/store';

const MAX = 2000;
const text = (v: unknown): string | null => {
  const s = v == null ? '' : typeof v === 'string' ? v.trim() : null;
  return s !== null && s.length <= MAX ? s : null;
};

export async function GET() {
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  const [settings, web] = await Promise.all([
    supabaseAdmin.from('tenant_settings').select('industry, rules, shipping_policy, payment_policy').eq('tenant_id', ctx.tenantId).maybeSingle(),
    supabaseAdmin.from('channel_connections').select('status').eq('tenant_id', ctx.tenantId).eq('provider', 'web').maybeSingle(),
  ]);
  if (settings.error || web.error) return NextResponse.json({ success: false, error: 'load_failed' }, { status: 500 });
  const s = settings.data;
  const { key, custom } = readIndustry(s?.industry);
  return NextResponse.json({
    success: true,
    assistant: {
      industry: key,
      customIndustry: custom,
      ...parseRules(s?.rules),
      shippingPolicy: s?.shipping_policy ?? '',
      paymentPolicy: s?.payment_policy ?? '',
      // The web connection is created with the first visitor; until then the chat is on.
      webChatEnabled: !web.data || web.data.status === 'active',
    },
  });
}

export async function PATCH(req: Request) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();
    const b = await readJson(req);
    const instructions = text(b?.instructions);
    const shipping = text(b?.shippingPolicy);
    const payment = text(b?.paymentPolicy);
    const custom = text(b?.customIndustry);
    if (!b || !INDUSTRY_KEYS.includes(b.industry) || !isTone(b.tone) || instructions === null || shipping === null || payment === null || custom === null || custom.length > MAX_CUSTOM_INDUSTRY) return invalidRequest();

    const before = await supabaseAdmin.from('tenant_settings').select('industry').eq('tenant_id', ctx.tenantId).maybeSingle();
    const saved = await supabaseAdmin.from('tenant_settings').upsert(
      {
        tenant_id: ctx.tenantId,
        industry: industryValue(b.industry, custom),
        rules: composeRules(b.tone, instructions),
        shipping_policy: shipping || null,
        payment_policy: payment || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id' },
    );
    if (saved.error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });

    if (typeof b.webChatEnabled === 'boolean') {
      const conn = await ensureWebConnection(ctx.tenantId);
      const r = await supabaseAdmin.from('channel_connections')
        .update({ status: b.webChatEnabled ? 'active' : 'disconnected' }).eq('id', conn.id).eq('tenant_id', ctx.tenantId);
      if (r.error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });
    }
    // Learn a new trade now, so its suggestions are ready when the catalogue opens.
    const trade = readIndustry(industryValue(b.industry, custom)).custom;
    if (trade && trade !== readIndustry(before.data?.industry).custom) after(() => learnTrade(req, ctx.tenantId, trade));
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

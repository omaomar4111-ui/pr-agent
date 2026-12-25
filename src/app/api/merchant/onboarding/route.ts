import { after, NextRequest, NextResponse } from 'next/server';
import { learnTrade } from '@/lib/catalog/store';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { industryValue, readIndustry, MAX_CUSTOM_INDUSTRY } from '@/lib/ai/industryPacks';
import { composeRules, isTone } from '@/lib/ai/tone';
import { sessionTenant, unauthorized, forbidden, cleanText, invalidRequest, readJson } from '@/lib/apiAuth';

/** What the assistant tells customers for each payment choice. */
const PAYMENT_LABELS: Record<string, string> = { instapay: 'إنستاباي', cod: 'كاش عند الاستلام', vodafone_cash: 'فودافون كاش والمحافظ' };

export interface MerchantOnboardingPayload {
  storeName: string;
  industry: string;
  /** The merchant's own words when the trade is not in the list. */
  customIndustry?: string;
  defaultShippingCost?: number;
  paymentMethods?: string[];
  instapayAddress?: string;
  aiTone?: 'friendly_egyptian' | 'formal_arabic' | 'luxury_concierge';
}

/** Whether this store already finished onboarding (so returning merchants skip it). */
export async function GET() {
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  const { data, error } = await supabaseAdmin.from('tenant_settings').select('industry').eq('tenant_id', ctx.tenantId).maybeSingle();
  if (error) return NextResponse.json({ success: false, error: 'load_failed' }, { status: 500 });
  return NextResponse.json({ success: true, done: Boolean(data?.industry) });
}

/**
 * Saves the store profile for the signed-in merchant's tenant. The tenant itself is created at signup
 * (create_tenant_for_user via src/lib/auth/signup.ts); this route never creates or invents a tenant id.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await sessionTenant();
    if (!ctx) return unauthorized();
    if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();

    const b = (await readJson(req)) as MerchantOnboardingPayload | null;
    if (!b) return invalidRequest();
    const storeName = cleanText(b.storeName, 200);
    const picked = cleanText(b.industry, 100);
    const industry = picked === 'general' ? industryValue('general', cleanText(b.customIndustry, MAX_CUSTOM_INDUSTRY) ?? '') : picked;
    if (!storeName || !industry) {
      return NextResponse.json(
        { success: false, error: 'اسم المتجر والمجال مطلوبين لإتمام إعداد الحساب' },
        { status: 400 }
      );
    }

    if (b.defaultShippingCost != null && !(Number(b.defaultShippingCost) >= 0 && Number(b.defaultShippingCost) < 100_000)) return invalidRequest();

    const tone = isTone(b.aiTone) ? b.aiTone : 'friendly_egyptian';
    const methods = Array.isArray(b.paymentMethods) ? b.paymentMethods.filter((m) => Object.hasOwn(PAYMENT_LABELS, m)).map((m) => PAYMENT_LABELS[m]) : [];
    const rules = composeRules(tone, '');
    const shippingPolicy =
      b.defaultShippingCost != null ? `تكلفة الشحن الافتراضية: ${Number(b.defaultShippingCost)} ج.م` : null;
    const paymentPolicy = [methods.length ? `طرق الدفع: ${methods.join('، ')}` : '', b.instapayAddress ? `إنستاباي: ${b.instapayAddress}` : '']
      .filter(Boolean)
      .join(' | ') || null;

    const { error: nameErr } = await supabaseAdmin.from('tenants').update({ name: storeName }).eq('id', ctx.tenantId);
    if (nameErr) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });

    const before = await supabaseAdmin.from('tenant_settings').select('industry').eq('tenant_id', ctx.tenantId).maybeSingle();
    const { error } = await supabaseAdmin.from('tenant_settings').upsert(
      {
        tenant_id: ctx.tenantId,
        industry,
        rules,
        shipping_policy: shippingPolicy,
        payment_policy: paymentPolicy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id' }
    );
    if (error) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });

    // Learn a new trade now, so its suggestions are ready when the catalogue opens.
    const trade = readIndustry(industry).custom;
    if (trade && trade !== readIndustry(before.data?.industry).custom) after(() => learnTrade(req, ctx.tenantId, trade));
    return NextResponse.json({
      success: true,
      tenantId: ctx.tenantId,
      profile: {
        storeName,
        industry,
        instapayAddress: b.instapayAddress ?? '',
        aiTone: tone,
      },
      message: 'تم حفظ بيانات متجرك بنجاح',
    });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

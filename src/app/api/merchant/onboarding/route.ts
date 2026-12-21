import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { sessionTenant, unauthorized, forbidden } from '@/lib/apiAuth';
import { instagramEnabled } from '@/lib/features';

export interface MerchantOnboardingPayload {
  storeName: string;
  industry: string;
  phoneNumber: string;
  instagramHandle?: string;
  shippingGovernorates?: string[];
  defaultShippingCost?: number;
  paymentMethods?: string[];
  instapayAddress?: string;
  aiTone?: 'friendly_egyptian' | 'formal_arabic' | 'luxury_concierge';
  autoDispatchShipping?: boolean;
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

    const b: MerchantOnboardingPayload = await req.json();
    const storeName = typeof b.storeName === 'string' ? b.storeName.trim() : '';
    const phoneNumber = typeof b.phoneNumber === 'string' ? b.phoneNumber.trim() : '';
    const industry = typeof b.industry === 'string' ? b.industry.trim() : '';
    if (!storeName || !phoneNumber || !industry) {
      return NextResponse.json(
        { success: false, error: 'اسم المتجر، رقم الهاتف، والمجال مطلوبين لإتمام إعداد الحساب' },
        { status: 400 }
      );
    }

    const tone = b.aiTone ?? 'friendly_egyptian';
    const methods = Array.isArray(b.paymentMethods) ? b.paymentMethods : [];
    const rules = `نبرة الرد: ${tone}`;
    const shippingPolicy =
      b.defaultShippingCost != null ? `تكلفة الشحن الافتراضية: ${Number(b.defaultShippingCost)} ج.م` : null;
    const paymentPolicy = [methods.length ? `طرق الدفع: ${methods.join('، ')}` : '', b.instapayAddress ? `إنستاباي: ${b.instapayAddress}` : '']
      .filter(Boolean)
      .join(' | ') || null;

    const { error: nameErr } = await supabaseAdmin.from('tenants').update({ name: storeName }).eq('id', ctx.tenantId);
    if (nameErr) return NextResponse.json({ success: false, error: 'update_failed' }, { status: 500 });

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

    const handle = instagramEnabled() && b.instagramHandle ? `@${b.instagramHandle.replace('@', '')}` : undefined;
    return NextResponse.json({
      success: true,
      tenantId: ctx.tenantId,
      profile: {
        storeName,
        industry,
        phoneNumber,
        instagramHandle: handle,
        instapayAddress: b.instapayAddress ?? '',
        aiTone: tone,
      },
      message: 'تم حفظ بيانات متجرك بنجاح',
    });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

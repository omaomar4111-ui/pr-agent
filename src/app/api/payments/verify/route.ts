import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { reserveCredits, commitCredits, releaseCredits } from '@/lib/creditLedger';
import { requireTenant } from '@/lib/auth/requireTenant';
import { verifyPayment, type OcrResult, type DbClient } from '@/lib/payments/verifyPayment';

const PROMPT = `أنت خبير فحص إيصالات الدفع الإلكتروني في مصر (InstaPay و Vodafone Cash).
افحص الصورة واستخرج JSON فقط بالحقول: isValid, paymentPlatform (INSTAPAY|VODAFONE_CASH|ORANGE_CASH|ETISALAT_CASH|UNKNOWN), amount (رقم), transactionReference, confidenceScore (0-1), tamperingFlags (مصفوفة), statusMessage.`;

async function geminiOcr(imageBase64: string, mimeType: string): Promise<OcrResult> {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!apiKey) throw new Error('ocr_unconfigured');
  const data = imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: PROMPT }, { inlineData: { mimeType, data } }] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw new Error('ocr_http');
    const json = await res.json();
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error('ocr_empty');
    const p = JSON.parse(raw);
    return {
      isValid: p.isValid === true,
      paymentPlatform: String(p.paymentPlatform ?? 'UNKNOWN'),
      amount: Number(p.amount),
      transactionReference: String(p.transactionReference ?? ''),
      confidenceScore: Number(p.confidenceScore) || 0,
      tamperingFlags: Array.isArray(p.tamperingFlags) ? p.tamperingFlags.map(String) : [],
    };
  } finally {
    clearTimeout(timer);
  }
}

const HTTP: Record<string, number> = {
  insufficient_credits: 402, no_subscription: 402, trial_expired: 402, credits_unavailable: 503, ocr_failed: 502,
};

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTenant();
    if (!ctx) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const body = await req.json();
    const { imageBase64, mimeType = 'image/jpeg', orderId, action } = body;
    if (!orderId || typeof orderId !== 'string') return NextResponse.json({ error: 'orderId is required' }, { status: 400 });

    if (action === 'approve') {
      if (ctx.role === 'viewer') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
      const { data } = await supabaseAdmin
        .from('orders')
        .update({ payment_verified: true, status: 'confirmed', updated_at: new Date().toISOString() })
        .eq('id', orderId)
        .eq('tenant_id', ctx.tenantId)
        .select('id');
      if (!data || data.length === 0) return NextResponse.json({ error: 'order_not_found' }, { status: 404 });
      return NextResponse.json({ success: true, orderId });
    }

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return NextResponse.json({ error: 'imageBase64 or action is required' }, { status: 400 });
    }

    const result = await verifyPayment(
      {
        db: supabaseAdmin as unknown as DbClient,
        reserve: reserveCredits,
        commit: commitCredits,
        release: (id) => releaseCredits(id, 'ocr_failed'),
        ocr: geminiOcr,
      },
      { tenantId: ctx.tenantId, orderId, imageBase64, mimeType },
    );

    if (result.status === 'error') return NextResponse.json({ success: false, error: result.reason }, { status: HTTP[result.reason] ?? 500 });
    if (result.status === 'rejected') {
      return NextResponse.json({ success: false, status: 'rejected', reason: result.reason }, { status: result.reason === 'order_not_found' ? 404 : 409 });
    }
    return NextResponse.json({ success: true, status: result.status, ...(result.status === 'needs_review' ? { reason: result.reason } : {}) });
  } catch {
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

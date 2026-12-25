import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { isUuid, readJson } from '@/lib/apiAuth';
import { requireTenant } from '@/lib/auth/requireTenant';
import { priceItems, matchProduct, type ProductRow } from '@/lib/orders/pricing';
import { randomInt } from 'node:crypto';
import { geminiGenerationConfig, geminiText, geminiUrl } from '@/lib/ai/models';

export interface ExtractedOrder {
  customerName?: string;
  phone?: string;
  alternatePhone?: string;
  governorate?: string;
  cityArea?: string;
  detailedAddress?: string;
  items: Array<{
    name: string;
    size?: string;
    color?: string;
    quantity: number;
    estimatedPrice: number;
  }>;
  totalAmount: number;
  paymentMethod: 'COD' | 'INSTAPAY' | 'VODAFONE_CASH';
  shippingCost: number;
  notes?: string;
  confidenceScore: number;
  isReadyForDispatch: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireTenant();
    if (!ctx) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const tenantId = ctx.tenantId;
    const body = (await readJson(req)) ?? {};
    const { chatTranscript, latestMessage, message, conversationId } = body;

    const textToAnalyze = chatTranscript || latestMessage || message;
    if (!textToAnalyze) {
      return NextResponse.json({ error: 'Text transcript is required' }, { status: 400 });
    }

    if (conversationId) {
      const conv = isUuid(conversationId)
        ? await supabaseAdmin.from('conversations').select('id').eq('id', conversationId).eq('tenant_id', tenantId).maybeSingle()
        : { data: null };
      if (!conv.data) return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
    }

    const { data: productRows } = await supabaseAdmin
      .from('products')
      .select('id,name,price,in_stock')
      .eq('tenant_id', tenantId);
    const products = (productRows || []) as ProductRow[];

    const apiKey = process.env.GEMINI_API_KEY || '';
    let extractedData: ExtractedOrder;

    // 1. Try Gemini 4 Argon Extraction
    if (apiKey) {
      try {
        const prompt = `
أنت الآن "4 Argon Checkout & Entity Parser" المتخصص في تحليل محادثات التجارة الإلكترونية المصرية واستخراج بيانات الشحن والبوالص.
حلل المحادثة الآتية واستخرج بيانات العميل والأوردر بتنسيق JSON دقيق:

المحادثة:
"""
${textToAnalyze}
"""

أرجع فقط كائن JSON بالصيغة الآتية دون أي نصوص إضافية:
{
  "customerName": "اسم العميل إن وُجد",
  "phone": "رقم الهاتف الأساسي (01xxxxxxxxx)",
  "alternatePhone": "رقم بديل إن وُجد",
  "governorate": "المحافظة",
  "cityArea": "المنطقة",
  "detailedAddress": "العنوان بالتفصيل",
  "items": [
    {
      "name": "اسم الموديل",
      "size": "المقاس",
      "color": "اللون",
      "quantity": 1,
      "estimatedPrice": 0
    }
  ],
  "totalAmount": 0,
  "paymentMethod": "COD",
  "shippingCost": 0,
  "notes": "ملاحظات",
  "confidenceScore": 0.95,
  "isReadyForDispatch": true
}
`.trim();

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);

        const res = await fetch(geminiUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: geminiGenerationConfig({ responseMimeType: 'application/json' })
          })
        });

        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          const rawText = geminiText(data);
          if (rawText) {
            extractedData = JSON.parse(rawText);
          } else {
            extractedData = parseEgyptianOrder(textToAnalyze, products);
          }
        } else {
          extractedData = parseEgyptianOrder(textToAnalyze, products);
        }
      } catch (e) {
        extractedData = parseEgyptianOrder(textToAnalyze, products);
      }
    } else {
      extractedData = parseEgyptianOrder(textToAnalyze, products);
    }

    // 2. Persist in Supabase `orders` table
    const random4 = randomInt(1000, 10000);
    const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${random4}`;

    // Prices come from the tenant's products table only; unknown product => needs_review.
    const priced = priceItems(products, (extractedData.items || []).map((i) => ({ name: i.name, size: i.size, color: i.color, quantity: i.quantity })));
    extractedData.items = extractedData.items.map((i, idx) => ({ ...i, estimatedPrice: priced.items[idx]?.unitPrice ?? 0 }));
    extractedData.totalAmount = priced.total;
    if (priced.needsReview) extractedData.isReadyForDispatch = false;

    const firstItem = extractedData.items?.[0];

    const { data: savedOrder, error: orderError } = await supabaseAdmin
      .from('orders')
      .insert({
        tenant_id: tenantId,
        conversation_id: conversationId || null,
        order_number: orderNumber,
        customer_name: extractedData.customerName || 'عميل محادثة',
        phone: extractedData.phone || '01000000000',
        address: `${extractedData.detailedAddress || ''} - ${extractedData.cityArea || ''} - ${extractedData.governorate || ''}`.trim(),
        product: firstItem?.name || 'منتج براند',
        size: firstItem?.size || 'L',
        color: firstItem?.color || 'أسود',
        quantity: firstItem?.quantity || 1,
        total_amount: extractedData.totalAmount,
        payment_method: extractedData.paymentMethod || 'COD',
        payment_verified: false,
        status: priced.needsReview ? 'needs_review' : 'pending',
        raw_ai_extraction: extractedData
      })
      .select()
      .single();

    if (orderError || !savedOrder) {
      console.error('[orders.extract] insert failed', orderError?.code ?? null);
      return NextResponse.json({ success: false, error: 'insert_failed' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      engine: '4_ARGON_SUPABASE_PERSISTENT',
      order: savedOrder,
      data: extractedData,
      needs_review: priced.needsReview
    });

  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 500 });
  }
}

function parseEgyptianOrder(text: string, products: ProductRow[]): ExtractedOrder {
  const phoneRegex = /(?:01[0125][0-9]{8})/g;
  const phones = text.match(phoneRegex) || [];

  let size = 'L';
  const upper = text.toUpperCase();
  if (upper.includes('3XL') || upper.includes('XXXL')) size = '3XL';
  else if (upper.includes('2XL') || upper.includes('XXL')) size = '2XL';
  else if (upper.includes('XL')) size = 'XL';
  else if (upper.includes(' L ') || upper.includes('مقاس L') || upper.includes('مقاس لارج')) size = 'L';
  else if (upper.includes(' M ') || upper.includes('مقاس M') || upper.includes('مقاس ميديم')) size = 'M';

  let gov = 'القاهرة';
  let area = 'المعادي';

  if (text.includes('إسكندرية') || text.includes('اسكندرية')) gov = 'الإسكندرية';
  else if (text.includes('جيزة') || text.includes('الجيزة') || text.includes('الدقي') || text.includes('المهندسين') || text.includes('أكتوبر') || text.includes('زايد')) gov = 'الجيزة';
  else if (text.includes('طنطا') || text.includes('الغربية')) gov = 'الغربية';
  else if (text.includes('المنصورة') || text.includes('الدقهلية')) gov = 'الدقهلية';

  if (text.includes('المعادي')) area = 'المعادي';
  else if (text.includes('مدينة نصر')) area = 'مدينة نصر';
  else if (text.includes('مصر الجديدة')) area = 'مصر الجديدة';
  else if (text.includes('التجمع') || text.includes('القاهرة الجديدة')) area = 'التجمع الخامس';
  else if (text.includes('الدقي')) area = 'الدقي';
  else if (text.includes('أكتوبر') || text.includes('اكتوبر')) area = '6 أكتوبر';
  else if (text.includes('سموحة')) area = 'سموحة';

  let paymentMethod: 'COD' | 'INSTAPAY' | 'VODAFONE_CASH' = 'COD';
  if (text.includes('انستاباي') || text.includes('إنستاباي') || text.includes('instapay')) paymentMethod = 'INSTAPAY';
  else if (text.includes('فودافون كاش') || text.includes('vodafone cash')) paymentMethod = 'VODAFONE_CASH';

  const isReady = phones.length > 0 && text.length > 25;

  return {
    customerName: 'عميل بريميوم (من المحادثة)',
    phone: phones[0] || 'لم يتم تحديده',
    alternatePhone: phones[1] || undefined,
    governorate: gov,
    cityArea: area,
    detailedAddress: text.replace(phoneRegex, '').trim(),
    items: products
      .filter((p) => matchProduct([p], p.name) && text.toLowerCase().includes(p.name.toLowerCase()))
      .map((p) => ({ name: p.name, size, quantity: 1, estimatedPrice: Number(p.price) })),
    totalAmount: 0,
    paymentMethod: paymentMethod,
    shippingCost: 0,
    notes: 'معاينة مجانية واستلام مع مندوب بوسطة',
    confidenceScore: isReady ? 0.94 : 0.65,
    isReadyForDispatch: isReady
  };
}

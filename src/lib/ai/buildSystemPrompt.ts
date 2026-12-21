import { supabaseAdmin } from '@/lib/supabaseClient';

interface SettingsRow {
  industry?: string | null;
  rules?: string | null;
  shipping_policy?: string | null;
  payment_policy?: string | null;
}

interface ProductRow {
  name: string;
  price: number | string | null;
  in_stock?: boolean | null;
  sizes?: unknown;
  colors?: unknown;
}

const list = (v: unknown): string =>
  Array.isArray(v) && v.length ? v.join('، ') : '';

function productLine(p: ProductRow): string {
  const parts = [`- ${p.name}: ${p.price} ج.م`, p.in_stock === false ? 'غير متاح' : 'متاح'];
  const sizes = list(p.sizes);
  const colors = list(p.colors);
  if (sizes) parts.push(`المقاسات: ${sizes}`);
  if (colors) parts.push(`الألوان: ${colors}`);
  return parts.join(' | ');
}

/** Builds the tenant-specific system prompt from DB data only (no hardcoded catalog). */
export async function buildSystemPrompt(tenantId: string): Promise<string> {
  const [settingsRes, productsRes] = await Promise.all([
    supabaseAdmin.from('tenant_settings').select('industry, rules, shipping_policy, payment_policy').eq('tenant_id', tenantId).maybeSingle(),
    supabaseAdmin.from('products').select('name, price, in_stock, sizes, colors').eq('tenant_id', tenantId),
  ]);
  const s = (settingsRes.data ?? {}) as SettingsRow;
  const products = ((productsRes.data ?? []) as ProductRow[]);

  const lines: string[] = ['أنت مساعد مبيعات لمتجر على واتساب. رد بالعامية المصرية بشكل مختصر ومهذب.'];
  if (s.industry) lines.push(`مجال المتجر: ${s.industry}`);
  if (s.rules) lines.push(`قواعد التاجر:\n${s.rules}`);

  if (products.length) {
    lines.push(`المنتجات المتاحة (هذه القائمة هي المصدر الوحيد للأسعار):\n${products.map(productLine).join('\n')}`);
  } else {
    lines.push(
      'لا توجد منتجات مسجلة لهذا المتجر حاليًا. لا تخترع أي منتج أو سعر أو مخزون. ' +
        'لأي سؤال عن سعر أو توافر منتج اكتب فقط: [HANDOVER] لتحويل العميل لموظف بشري.',
    );
  }

  if (s.shipping_policy) lines.push(`سياسة الشحن: ${s.shipping_policy}`);
  if (s.payment_policy) lines.push(`سياسة الدفع: ${s.payment_policy}`);

  lines.push(
    'قواعد صارمة: لا تذكر سعرًا أو سياسة غير مكتوبة أعلاه. لو مش متأكد أو العميل طلب موظف بشري اكتب فقط: [HANDOVER]',
  );
  return lines.join('\n\n');
}

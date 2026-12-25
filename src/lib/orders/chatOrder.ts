import { priceItems, type ProductRow } from '@/lib/orders/pricing';

/** The assistant writes this once the customer has confirmed the summary. It is parsed, never shown. */
export const ORDER_FORMAT =
  '[ORDER]{"name":"اسم العميل","phone":"رقمه لو قاله","items":[{"name":"اسم المنتج أو الخدمة زي ما هو في القائمة","quantity":1}],"details":"العنوان أو المعاد أو المقاسات أو أي تفاصيل تانية"}[/ORDER]';
export const ORDER_MARKER = '[ORDER]';

export interface ChatOrder { name: string; phone: string; items: Array<{ name: string; quantity: number }>; details: string }

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Model output is untrusted: anything unexpected gives null, and a person takes the conversation. */
export function parseOrderReply(reply: string): ChatOrder | null {
  const raw = reply.match(/\[ORDER\]([\s\S]*?)\[\/ORDER\]/)?.[1];
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as { name?: unknown; phone?: unknown; items?: unknown; details?: unknown } | null;
    if (!o || !Array.isArray(o.items)) return null;
    const items = o.items.slice(0, 20)
      .map((i) => ({ name: text(i?.name, 200), quantity: Math.floor(Number(i?.quantity)) || 1 }))
      .filter((i) => i.name);
    if (!items.length) return null;
    const phone = text(o.phone, 30);
    return { name: text(o.name, 100), phone: /^\+?[\d٠-٩\s-]{7,20}$/.test(phone) ? phone : '', items, details: text(o.details, 500) };
  } catch {
    return null;
  }
}

/** Prices come from the merchant's catalogue only. Anything not in it waits for the merchant's review. */
export function buildOrder(order: ChatOrder, products: ProductRow[]) {
  const priced = priceItems(products, order.items);
  return {
    status: priced.needsReview ? 'needs_review' : 'new',
    customer_name: order.name || null,
    phone: order.phone || null,
    address: order.details || null,
    items: priced.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.unitPrice })),
    total_amount: priced.total,
  };
}

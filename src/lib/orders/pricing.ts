import { cleanDetails } from '@/lib/catalog/details';

export interface ProductRow { id: string; name: string; price: number | string; in_stock?: boolean | null; details?: unknown }
export interface DraftItem { name: string; size?: string; color?: string; quantity: number }
const OPEN_PRICE = ['from', 'quote'];
export interface PricedItem extends DraftItem { productId: string | null; unitPrice: number; known: boolean }

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export function matchProduct(products: ProductRow[], name: string): ProductRow | null {
  const n = norm(name);
  if (!n) return null;
  return products.find((p) => norm(p.name) === n)
    ?? products.find((p) => { const pn = norm(p.name); return pn.length > 1 && (n.includes(pn) || pn.includes(n)); })
    ?? null;
}

const MAX_QTY = 100;

/** Prices come only from the tenant's products table; any unknown item makes the order needs_review. */
export function priceItems(products: ProductRow[], items: DraftItem[]) {
  let unusual = false;
  const priced: PricedItem[] = items.map((it) => {
    const p = matchProduct(products, it.name);
    const asked = Math.floor(Number(it.quantity) || 1);
    const qty = Math.min(MAX_QTY, Math.max(1, asked));
    // "يبدأ من" and "حسب الطلب" are not final prices: the merchant sets the total.
    if (asked !== qty || (p && OPEN_PRICE.includes(cleanDetails(p.details).unit))) unusual = true;
    return { ...it, quantity: qty, productId: p?.id ?? null, unitPrice: p ? Number(p.price) : 0, known: !!p };
  });
  const needsReview = unusual || priced.length === 0 || priced.some((i) => !i.known);
  const total = priced.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  return { items: priced, total, needsReview };
}

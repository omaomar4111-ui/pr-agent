export interface ProductRow { id: string; name: string; price: number | string; in_stock?: boolean | null }
export interface DraftItem { name: string; size?: string; color?: string; quantity: number }
export interface PricedItem extends DraftItem { productId: string | null; unitPrice: number; known: boolean }

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export function matchProduct(products: ProductRow[], name: string): ProductRow | null {
  const n = norm(name);
  if (!n) return null;
  return products.find((p) => norm(p.name) === n)
    ?? products.find((p) => { const pn = norm(p.name); return pn.length > 1 && (n.includes(pn) || pn.includes(n)); })
    ?? null;
}

/** Prices come only from the tenant's products table; any unknown item makes the order needs_review. */
export function priceItems(products: ProductRow[], items: DraftItem[]) {
  const priced: PricedItem[] = items.map((it) => {
    const p = matchProduct(products, it.name);
    const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    return { ...it, quantity: qty, productId: p?.id ?? null, unitPrice: p ? Number(p.price) : 0, known: !!p };
  });
  const needsReview = priced.length === 0 || priced.some((i) => !i.known);
  const total = priced.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  return { items: priced, total, needsReview };
}

import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifyPayment, type DbClient, type OcrResult, type VerifyDeps } from '@/lib/payments/verifyPayment';
import { priceItems } from '@/lib/orders/pricing';

type Row = Record<string, unknown>;
// Fake DB mirroring: tenant-scoped filters and UNIQUE(tenant_id, transaction_reference).
function makeDb(orders: Row[]) {
  const payments: Row[] = [];
  const db = {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      let op: 'select' | 'insert' | 'update' = 'select';
      let payload: Row = {};
      const match = (r: Row) => filters.every(([c, v]) => r[c] === v);
      const run = () => {
        if (table === 'orders' && op === 'update') { orders.filter(match).forEach((r) => Object.assign(r, payload)); return { data: null, error: null }; }
        if (table === 'payments' && op === 'insert') {
          if (payments.some((p) => p.tenant_id === payload.tenant_id && p.transaction_reference === payload.transaction_reference))
            return { data: null, error: { code: '23505' } };
          payments.push(payload); return { data: null, error: null };
        }
        return { data: null, error: null };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (c: string, v: unknown) => { filters.push([c, v]); return q; },
        insert: (r: Row) => { op = 'insert'; payload = r; return q; },
        update: (r: Row) => { op = 'update'; payload = r; return q; },
        maybeSingle: async () => ({ data: orders.find(match) ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve(run()).then(res),
      };
      return q;
    },
  };
  return { db: db as unknown as DbClient, payments };
}

const good: OcrResult = { isValid: true, paymentPlatform: 'INSTAPAY', amount: 650, transactionReference: 'R1', confidenceScore: 0.95, tamperingFlags: [] };
function setup(ocr: Partial<OcrResult> = {}, reserveOk = true) {
  const orders: Row[] = [
    { id: 'o1', tenant_id: 'A', total_amount: 650, status: 'pending' },
    { id: 'oB', tenant_id: 'B', total_amount: 650, status: 'pending' },
  ];
  const { db, payments } = makeDb(orders);
  const ocrFn = vi.fn(async () => ({ ...good, ...ocr }));
  const deps: VerifyDeps = {
    db,
    reserve: vi.fn(async () => (reserveOk ? { ok: true, balance: 8 } : { ok: false, balance: 0, error: 'insufficient_credits' })),
    commit: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    ocr: ocrFn,
  };
  return { deps, orders, payments, ocrFn };
}

describe('verifyPayment', () => {
  it('confirms an order when amount matches', async () => {
    const s = setup();
    expect((await verifyPayment(s.deps, { tenantId: 'A', orderId: 'o1', imageBase64: 'x' })).status).toBe('verified');
    expect(s.orders[0].status).toBe('confirmed');
    expect(s.deps.reserve).toHaveBeenCalledWith('A', 2, 'vision_ocr_verify', expect.stringMatching(/^ocr:o1:/));
    expect(s.deps.commit).toHaveBeenCalled();
  });

  it('rejects the same receipt twice', async () => {
    const s = setup();
    await verifyPayment(s.deps, { tenantId: 'A', orderId: 'o1', imageBase64: 'x' });
    const second = await verifyPayment(s.deps, { tenantId: 'A', orderId: 'o1', imageBase64: 'y' });
    expect(second).toEqual({ status: 'rejected', reason: 'duplicate_reference' });
    expect(s.payments).toHaveLength(1);
  });

  it('same reference under another tenant is allowed (uniqueness is per tenant)', async () => {
    const s = setup();
    await verifyPayment(s.deps, { tenantId: 'A', orderId: 'o1', imageBase64: 'x' });
    expect((await verifyPayment(s.deps, { tenantId: 'B', orderId: 'oB', imageBase64: 'x' })).status).toBe('verified');
  });

  it('amount mismatch => needs_review, order not confirmed', async () => {
    const s = setup({ amount: 500 });
    const r = await verifyPayment(s.deps, { tenantId: 'A', orderId: 'o1', imageBase64: 'x' });
    expect(r).toMatchObject({ status: 'needs_review', reason: 'amount_mismatch' });
    expect(s.orders[0].status).toBe('needs_review');
    expect(s.orders[0].payment_verified).toBeUndefined();
  });

  it("order of another tenant => rejected, no OCR, no credits", async () => {
    const s = setup();
    const r = await verifyPayment(s.deps, { tenantId: 'A', orderId: 'oB', imageBase64: 'x' });
    expect(r).toEqual({ status: 'rejected', reason: 'order_not_found' });
    expect(s.ocrFn).not.toHaveBeenCalled();
    expect(s.deps.reserve).not.toHaveBeenCalled();
    expect(s.orders[1].status).toBe('pending');
  });

  it('no credits => error and OCR never runs', async () => {
    const s = setup({}, false);
    const r = await verifyPayment(s.deps, { tenantId: 'A', orderId: 'o1', imageBase64: 'x' });
    expect(r).toEqual({ status: 'error', reason: 'insufficient_credits' });
    expect(s.ocrFn).not.toHaveBeenCalled();
  });

  it('OCR failure releases the reservation', async () => {
    const s = setup();
    s.deps.ocr = vi.fn(async () => { throw new Error('boom'); });
    expect(await verifyPayment(s.deps, { tenantId: 'A', orderId: 'o1', imageBase64: 'x' })).toEqual({ status: 'error', reason: 'ocr_failed' });
    expect(s.deps.release).toHaveBeenCalled();
    expect(s.deps.commit).not.toHaveBeenCalled();
  });
});

describe('priceItems', () => {
  const products = [{ id: 'p1', name: 'هودي', price: 700 }];
  it('prices from products', () => {
    const r = priceItems(products, [{ name: 'هودي أسود', quantity: 2 }]);
    expect(r).toMatchObject({ total: 1400, needsReview: false });
  });
  it('unknown product => needs_review, price 0', () => {
    const r = priceItems(products, [{ name: 'جاكت', quantity: 1 }]);
    expect(r).toMatchObject({ total: 0, needsReview: true });
  });
  it('no items => needs_review', () => expect(priceItems(products, []).needsReview).toBe(true));
});

describe('migration + source guards', () => {
  const dir = join(process.cwd(), 'supabase/migrations');
  const sql = readFileSync(join(dir, readdirSync(dir).find((f) => f.includes('payments_tenant_unique'))!), 'utf8');
  it('is tenant scoped and idempotent', () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_tenant_reference\s+ON public\.payments \(tenant_id, transaction_reference\)/);
    expect(sql).toMatch(/DROP CONSTRAINT/);
    expect(sql).not.toMatch(/\bDROP TABLE\b/i);
  });
  it('routes carry no hardcoded prices or body tenant', () => {
    for (const f of ['src/app/api/orders/extract/route.ts', 'src/app/api/payments/verify/route.ts', 'src/app/api/orders/route.ts']) {
      const src = readFileSync(join(process.cwd(), f), 'utf8');
      expect(src).not.toMatch(/\b(650|1850)\b/);
      expect(src).not.toMatch(/tenantSlug|tenantId'\)|body\.tenant/);
      expect(src).toMatch(/requireTenant/);
    }
  });
});

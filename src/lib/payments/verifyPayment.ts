import { createHash } from 'node:crypto';

export interface OcrResult {
  isValid: boolean;
  paymentPlatform: string;
  amount: number;
  transactionReference: string;
  confidenceScore: number;
  tamperingFlags: string[];
  statusMessage?: string;
}

type Row = Record<string, unknown>;
interface Q {
  select(cols?: string): Q;
  eq(c: string, v: unknown): Q;
  insert(row: Row): Q;
  update(row: Row): Q;
  maybeSingle(): PromiseLike<{ data: Row | null; error: { code?: string; message?: string } | null }>;
  then: PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>['then'];
}
export interface DbClient { from(table: string): Q }

export interface ReserveRes { ok: boolean; balance: number; error?: string }
export interface VerifyDeps {
  db: DbClient;
  reserve: (tenantId: string, amount: number, action: 'vision_ocr_verify', id: string) => Promise<ReserveRes>;
  commit: (id: string) => Promise<unknown>;
  release: (id: string) => Promise<unknown>;
  ocr: (imageBase64: string, mimeType: string) => Promise<OcrResult>;
}
export interface VerifyInput { tenantId: string; orderId: string; imageBase64: string; mimeType?: string }

export type VerifyOutcome =
  | { status: 'verified'; paymentId?: string }
  | { status: 'needs_review'; reason: 'amount_mismatch' | 'low_confidence' | 'ocr_invalid'; paymentId?: string }
  | { status: 'rejected'; reason: 'order_not_found' | 'duplicate_reference' | 'no_reference' }
  | { status: 'error'; reason: 'insufficient_credits' | 'no_subscription' | 'trial_expired' | 'credits_unavailable' | 'ocr_failed' };

const CREDIT_COST = 2;
const MIN_CONFIDENCE = 0.8;

export async function verifyPayment(deps: VerifyDeps, input: VerifyInput): Promise<VerifyOutcome> {
  const { db } = deps;
  // Tenant-scoped lookup: an order of another tenant looks exactly like a missing one.
  const { data: order } = await db.from('orders').select('id,total_amount').eq('id', input.orderId).eq('tenant_id', input.tenantId).maybeSingle();
  if (!order) return { status: 'rejected', reason: 'order_not_found' };

  const digest = createHash('sha256').update(input.imageBase64).digest('hex').slice(0, 24);
  const reservationId = `ocr:${input.orderId}:${digest}`;
  let reserved: ReserveRes;
  try {
    reserved = await deps.reserve(input.tenantId, CREDIT_COST, 'vision_ocr_verify', reservationId);
  } catch {
    return { status: 'error', reason: 'credits_unavailable' };
  }
  if (!reserved.ok) {
    const e = reserved.error;
    return { status: 'error', reason: e === 'no_subscription' || e === 'trial_expired' ? e : 'insufficient_credits' };
  }

  let ocr: OcrResult;
  try {
    ocr = await deps.ocr(input.imageBase64, input.mimeType ?? 'image/jpeg');
  } catch {
    await deps.release(reservationId).catch(() => undefined);
    return { status: 'error', reason: 'ocr_failed' };
  }
  await deps.commit(reservationId);

  const ref = (ocr.transactionReference ?? '').toString().trim();
  if (!ref) return { status: 'rejected', reason: 'no_reference' };

  const expected = Number(order.total_amount);
  const amountOk = Number.isFinite(ocr.amount) && Math.abs(Number(ocr.amount) - expected) < 0.01;
  let outcome: VerifyOutcome;
  if (!ocr.isValid || (ocr.tamperingFlags?.length ?? 0) > 0) outcome = { status: 'needs_review', reason: 'ocr_invalid' };
  else if (ocr.confidenceScore < MIN_CONFIDENCE) outcome = { status: 'needs_review', reason: 'low_confidence' };
  else if (!amountOk) outcome = { status: 'needs_review', reason: 'amount_mismatch' };
  else outcome = { status: 'verified' };

  // Atomic duplicate guard: UNIQUE(tenant_id, transaction_reference) decides, not a read-then-write.
  const { error: insErr } = await db.from('payments').insert({
    tenant_id: input.tenantId,
    order_id: input.orderId,
    platform: ['INSTAPAY', 'VODAFONE_CASH', 'ORANGE_CASH', 'ETISALAT_CASH'].includes(ocr.paymentPlatform) ? ocr.paymentPlatform : 'UNKNOWN',
    amount: Number(ocr.amount) || 0,
    transaction_reference: ref,
    is_valid: outcome.status === 'verified',
    confidence_score: Math.min(Math.max(Number(ocr.confidenceScore) || 0, 0), 9.99),
    status: outcome.status,
  }) as unknown as { error: { code?: string } | null };
  if (insErr) {
    if (insErr.code === '23505') return { status: 'rejected', reason: 'duplicate_reference' };
    throw new Error('payment insert failed');
  }

  const orderPatch: Row = outcome.status === 'verified'
    ? { status: 'confirmed', payment_verified: true, payment_reference: ref, updated_at: new Date().toISOString() }
    : { status: 'needs_review', updated_at: new Date().toISOString() };
  await db.from('orders').update(orderPatch).eq('id', input.orderId).eq('tenant_id', input.tenantId);
  return outcome;
}

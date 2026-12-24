export const PLANS = ['trial', 'starter', 'growth', 'enterprise'] as const;
export const STATUSES = ['active', 'past_due', 'cancelled', 'expired', 'trial'] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ManualPaymentInput {
  tenantId: string;
  amount: number;
  extendDays: number | null;
  plan: string | null;
  status: string | null;
  note: string;
  idempotencyKey: string;
}

export type ParseResult = { ok: true; value: ManualPaymentInput } | { ok: false; error: string };

export function parseManualPayment(body: unknown): ParseResult {
  const b = (body ?? {}) as Record<string, unknown>;
  const tenantId = typeof b.tenantId === 'string' ? b.tenantId.trim() : '';
  if (!UUID_RE.test(tenantId)) return { ok: false, error: 'invalid_tenant' };
  const amount = b.amount === undefined || b.amount === null || b.amount === '' ? 0 : Number(b.amount);
  if (!Number.isInteger(amount) || amount < 0 || amount > 1_000_000) return { ok: false, error: 'invalid_amount' };
  const hasExt = b.extendDays !== undefined && b.extendDays !== null && b.extendDays !== '';
  const extendDays = hasExt ? Number(b.extendDays) : null;
  if (extendDays !== null && (!Number.isInteger(extendDays) || extendDays < 1 || extendDays > 366))
    return { ok: false, error: 'invalid_extend_days' };
  const plan = typeof b.plan === 'string' && b.plan ? b.plan : null;
  if (plan && !(PLANS as readonly string[]).includes(plan)) return { ok: false, error: 'invalid_plan' };
  const status = typeof b.status === 'string' && b.status ? b.status : null;
  if (status && !(STATUSES as readonly string[]).includes(status)) return { ok: false, error: 'invalid_status' };
  if (amount === 0 && extendDays === null && !plan && !status) return { ok: false, error: 'nothing_to_apply' };
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 200) : '';
  const idempotencyKey = typeof b.idempotencyKey === 'string' ? b.idempotencyKey.trim() : '';
  if (idempotencyKey.length < 8 || idempotencyKey.length > 100) return { ok: false, error: 'invalid_idempotency_key' };
  return { ok: true, value: { tenantId, amount, extendDays, plan, status, note, idempotencyKey } };
}

export interface GrantClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface GrantResult {
  applied: boolean;
  creditsBalance: number;
  currentPeriodEnd: string | null;
}

/** The only way credits are granted by hand: one atomic SQL RPC. */
export async function applyManualPayment(client: GrantClient, input: ManualPaymentInput, actorId: string): Promise<GrantResult> {
  const { data, error } = await client.rpc('admin_grant_credits', {
    p_tenant_id: input.tenantId,
    p_amount: input.amount,
    p_note: input.note,
    p_actor: actorId,
    p_idempotency_key: input.idempotencyKey,
    p_extend_days: input.extendDays,
    p_plan: input.plan,
    p_status: input.status,
  });
  if (error) throw new Error('grant_failed');
  const row = (Array.isArray(data) ? data[0] : data) as
    | { applied: boolean; credits_balance: number; current_period_end: string | null }
    | undefined;
  if (!row) throw new Error('grant_failed');
  return { applied: row.applied, creditsBalance: row.credits_balance, currentPeriodEnd: row.current_period_end };
}

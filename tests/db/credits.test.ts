import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Sub = { balance: number; status: string; trialEndsAt: number | null };
type Res = { tenant: string; amount: number; status: 'held' | 'committed' | 'released' };

// Fake DB that mirrors the SQL RPC semantics (each rpc call is atomic, like the row-locked SQL).
const subs = new Map<string, Sub>();
const reservations = new Map<string, Res>();
const rpcCalls: string[] = [];

const rpc = vi.hoisted(() => ({ fn: null as unknown as ReturnType<typeof vi.fn> }));
rpc.fn = vi.fn(async (fn: string, args: Record<string, unknown>) => {
  rpcCalls.push(fn);
  await Promise.resolve();
  if (fn === 'reserve_credits') {
    const id = args.p_reservation_id as string;
    const tenant = args.p_tenant_id as string;
    const amount = args.p_amount as number;
    const sub = subs.get(tenant);
    if (reservations.has(id)) return { data: [{ success: true, new_balance: sub?.balance ?? 0, reservation_id: id, error: null }], error: null };
    if (!sub) return { data: [{ success: false, new_balance: 0, reservation_id: id, error: 'no_subscription' }], error: null };
    if (sub.status === 'trial' && sub.trialEndsAt !== null && sub.trialEndsAt < Date.now())
      return { data: [{ success: false, new_balance: sub.balance, reservation_id: id, error: 'trial_expired' }], error: null };
    if (sub.balance < amount) return { data: [{ success: false, new_balance: sub.balance, reservation_id: id, error: 'insufficient_credits' }], error: null };
    sub.balance -= amount;
    reservations.set(id, { tenant, amount, status: 'held' });
    return { data: [{ success: true, new_balance: sub.balance, reservation_id: id, error: null }], error: null };
  }
  if (fn === 'commit_credits') {
    const r = reservations.get(args.p_reservation_id as string);
    if (r && r.status === 'held') r.status = 'committed';
    return { data: [{ success: true, error: null }], error: null };
  }
  if (fn === 'release_credits') {
    const r = reservations.get(args.p_reservation_id as string);
    if (!r || r.status !== 'held') return { data: [{ success: false, new_balance: 0, error: 'reservation_not_found_or_settled' }], error: null };
    r.status = 'released';
    const sub = subs.get(r.tenant)!;
    sub.balance += r.amount;
    return { data: [{ success: true, new_balance: sub.balance, error: null }], error: null };
  }
  return { data: null, error: { message: 'unknown rpc' } };
});

vi.mock('@/lib/supabaseClient', () => ({
  supabaseAdmin: { rpc: (...a: unknown[]) => rpc.fn(...a) },
  isSupabaseConfigured: () => true,
}));

import { reserveCredits, commitCredits, releaseCredits } from '@/lib/creditLedger';

const T = '00000000-0000-0000-0000-000000000001';

beforeEach(() => {
  subs.clear();
  reservations.clear();
  rpcCalls.length = 0;
  rpc.fn.mockClear();
  vi.unstubAllEnvs();
});

describe('reserveCredits', () => {
  it('20 parallel reservations on balance 10 -> exactly 10 succeed, balance 0', async () => {
    subs.set(T, { balance: 10, status: 'active', trialEndsAt: null });
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => reserveCredits(T, 1, 'ai_reply', `r-${i}`)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(results.filter((r) => r.error === 'insufficient_credits')).toHaveLength(10);
    expect(subs.get(T)!.balance).toBe(0);
  });

  it('same reservationId twice -> single deduction', async () => {
    subs.set(T, { balance: 10, status: 'active', trialEndsAt: null });
    const a = await reserveCredits(T, 3, 'ai_reply', 'reply:m1');
    const b = await reserveCredits(T, 3, 'ai_reply', 'reply:m1');
    expect(a.ok && b.ok).toBe(true);
    expect(subs.get(T)!.balance).toBe(7);
  });

  it('expired trial -> trial_expired, no deduction', async () => {
    subs.set(T, { balance: 10, status: 'trial', trialEndsAt: Date.now() - 1000 });
    const r = await reserveCredits(T, 1, 'ai_reply', 'x');
    expect(r).toMatchObject({ ok: false, error: 'trial_expired', balance: 10 });
    expect(subs.get(T)!.balance).toBe(10);
  });

  it('no subscription -> no_subscription', async () => {
    const r = await reserveCredits(T, 1, 'ai_reply', 'x');
    expect(r).toMatchObject({ ok: false, error: 'no_subscription', balance: 0 });
  });

  it('rejects non-positive amounts without calling the DB', async () => {
    const r = await reserveCredits(T, 0, 'ai_reply', 'x');
    expect(r.ok).toBe(false);
    expect(rpc.fn).not.toHaveBeenCalled();
  });

  it('throws on RPC transport error (no silent fallback balance)', async () => {
    rpc.fn.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    await expect(reserveCredits(T, 1, 'ai_reply', 'x')).rejects.toThrow();
  });
});

describe('release / commit', () => {
  it('release restores the balance', async () => {
    subs.set(T, { balance: 10, status: 'active', trialEndsAt: null });
    await reserveCredits(T, 4, 'ai_reply', 'r1');
    expect(subs.get(T)!.balance).toBe(6);
    await releaseCredits('r1', 'llm_failed');
    expect(subs.get(T)!.balance).toBe(10);
  });

  it('commit keeps the deduction and release after commit does not refund', async () => {
    subs.set(T, { balance: 10, status: 'active', trialEndsAt: null });
    await reserveCredits(T, 4, 'ai_reply', 'r1');
    await commitCredits('r1');
    await releaseCredits('r1', 'late');
    expect(subs.get(T)!.balance).toBe(6);
  });
});

describe('production guard', () => {
  it('uses only RPCs, never reads/writes tenant_subscriptions', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/creditLedger.ts'), 'utf8');
    expect(src).not.toMatch(/current_credits_balance/);
    expect(src).not.toMatch(/tenant_subscriptions/);
    expect(src).not.toMatch(/inMemoryBalances|\?\?\s*500/);
  });

  it('fails closed when Supabase is not configured in production', async () => {
    vi.resetModules();
    vi.doMock('@/lib/supabaseClient', () => ({ supabaseAdmin: { rpc: (...a: unknown[]) => rpc.fn(...a) }, isSupabaseConfigured: () => false }));
    vi.stubEnv('NODE_ENV', 'production');
    const mod = await import('@/lib/creditLedger');
    await expect(mod.reserveCredits(T, 1, 'ai_reply', 'x')).rejects.toThrow();
    vi.doUnmock('@/lib/supabaseClient');
  });
});

describe('migration', () => {
  const dir = join(process.cwd(), 'supabase', 'migrations');
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const file = files.find((f) => /credits_trial/.test(f));
  const sql = file ? readFileSync(join(dir, file), 'utf8') : '';

  it('exists', () => expect(file).toBeTruthy());
  it('reserve_credits checks trial expiry', () => {
    expect(sql).toMatch(/trial_expired/);
    expect(sql).toMatch(/trial_ends_at/);
  });
  for (const fn of ['update_updated_at', 'reserve_credits', 'commit_credits', 'release_credits', 'get_current_tenant_id', 'spend_credits', 'grant_credits']) {
    it(`sets search_path on ${fn}`, () => {
      const re = new RegExp(`(ALTER FUNCTION (public\\.)?${fn}\\([^)]*\\)\\s+SET search_path = public|FUNCTION (public\\.)?${fn}\\([\\s\\S]*?SET search_path = public)`, 'i');
      expect(sql).toMatch(re);
    });
  }
});

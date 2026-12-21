import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createAdminPaymentsHandlers, type AdminDeps } from '@/lib/admin/paymentsApi';
import { parseOwnerEmails, isPlatformOwnerEmail } from '@/lib/admin/platformOwner';

const T1 = '11111111-1111-4111-8111-111111111111';
const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261227_admin_grant.sql'), 'utf8');

// Fake mirroring admin_grant_credits: one ledger row per key, balance + audit only when applied.
function makeFake() {
  const ledger = new Set<string>();
  const audit: Array<Record<string, unknown>> = [];
  const sub = { credits: 100, end: '2026-12-01T00:00:00Z' };
  const calls: Array<Record<string, unknown>> = [];
  const client = {
    async rpc(fn: string, a: Record<string, unknown>) {
      calls.push({ fn, ...a });
      if (fn !== 'admin_grant_credits') return { data: null, error: { message: 'unknown' } };
      const key = `admin_grant:${a.p_idempotency_key}`;
      if (ledger.has(key)) return { data: [{ applied: false, credits_balance: sub.credits, current_period_end: sub.end }], error: null };
      ledger.add(key);
      sub.credits += a.p_amount as number;
      if (a.p_extend_days) sub.end = '2027-01-15T00:00:00Z';
      audit.push({ actor: a.p_actor, tenant: a.p_tenant_id, amount: a.p_amount });
      return { data: [{ applied: true, credits_balance: sub.credits, current_period_end: sub.end }], error: null };
    },
  };
  return { client, ledger, audit, sub, calls };
}

function deps(user: { userId: string; email: string } | null, fake = makeFake()): AdminDeps & { fake: ReturnType<typeof makeFake> } {
  return {
    getUser: async () => user,
    isOwner: (e) => isPlatformOwnerEmail(e, 'Boss@Example.test, other@example.test'),
    client: fake.client,
    listTenants: async () => [{ id: T1, name: 'x', plan: 'trial', status: 'trial', credits_balance: 1, current_period_end: null }],
    fake,
  };
}
const post = (body: unknown) => new Request('http://x/api/admin/payments', { method: 'POST', body: JSON.stringify(body) });
const body = { tenantId: T1, amount: 500, extendDays: 30, idempotencyKey: 'key-12345678', note: 'instapay' };
const owner = { userId: 'u-owner', email: 'boss@example.test' };

describe('platform owner allowlist', () => {
  it('parses case-insensitively; empty allowlist = nobody', () => {
    expect(parseOwnerEmails(' A@x.test,b@x.test ').has('a@x.test')).toBe(true);
    expect(isPlatformOwnerEmail('a@x.test', '')).toBe(false);
    expect(isPlatformOwnerEmail('a@x.test', undefined)).toBe(false);
    expect(isPlatformOwnerEmail(null, 'a@x.test')).toBe(false);
  });
});

describe('admin payments route authorization', () => {
  it('401 without a session (GET and POST), RPC never called', async () => {
    const d = deps(null);
    const h = createAdminPaymentsHandlers(d);
    expect((await h.GET()).status).toBe(401);
    expect((await h.POST(post(body))).status).toBe(401);
    expect(d.fake.calls).toHaveLength(0);
  });
  it('403 for a normal tenant owner/admin, RPC never called', async () => {
    const d = deps({ userId: 'u-merchant', email: 'merchant@example.test' });
    const h = createAdminPaymentsHandlers(d);
    expect((await h.GET()).status).toBe(403);
    expect((await h.POST(post(body))).status).toBe(403);
    expect(d.fake.calls).toHaveLength(0);
  });
  it('200 for the platform owner and tenant list returned', async () => {
    const h = createAdminPaymentsHandlers(deps(owner));
    const g = await h.GET();
    expect(g.status).toBe(200);
    expect((await g.json()).tenants).toHaveLength(1);
  });
  it('actor comes from the session, not the body', async () => {
    const d = deps(owner);
    await createAdminPaymentsHandlers(d).POST(post({ ...body, actor: 'evil', p_actor: 'evil' }));
    expect(d.fake.calls[0].p_actor).toBe('u-owner');
  });
});

describe('admin payments POST', () => {
  it('applies once; double submit with the same key does not double-credit', async () => {
    const d = deps(owner);
    const h = createAdminPaymentsHandlers(d);
    const a = await (await h.POST(post(body))).json();
    const b = await (await h.POST(post(body))).json();
    expect(a).toMatchObject({ applied: true, creditsBalance: 600 });
    expect(b).toMatchObject({ applied: false, creditsBalance: 600 });
    expect(d.fake.sub.credits).toBe(600);
    expect(d.fake.audit).toHaveLength(1);
    const c = await (await h.POST(post({ ...body, idempotencyKey: 'key-other-123' }))).json();
    expect(c.creditsBalance).toBe(1100);
  });
  it('rejects bad input with 400 and no RPC', async () => {
    const d = deps(owner);
    const h = createAdminPaymentsHandlers(d);
    for (const bad of [
      { ...body, tenantId: 'nope' },
      { ...body, amount: -5 },
      { ...body, amount: 1.5 },
      { ...body, extendDays: 0 },
      { ...body, plan: 'gold' },
      { ...body, idempotencyKey: 'x' },
      { tenantId: T1, idempotencyKey: 'key-12345678' },
    ])
      expect((await h.POST(post(bad))).status).toBe(400);
    expect(d.fake.calls).toHaveLength(0);
  });
  it('RPC error becomes a generic 500 with no detail', async () => {
    const d = deps(owner);
    d.client = { rpc: async () => ({ data: null, error: { message: 'secret detail' } }) };
    const r = await createAdminPaymentsHandlers(d).POST(post(body));
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain('secret');
  });
});

describe('20261227_admin_grant.sql', () => {
  it('is SECURITY DEFINER, pinned search_path, service_role only', () => {
    expect(sql).toMatch(/SECURITY DEFINER/);
    expect(sql).toMatch(/SET search_path = public/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.admin_grant_credits[^;]*FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.admin_grant_credits[^;]*TO service_role/);
  });
  it('is idempotent via the ledger unique key and locks the subscription row', () => {
    expect(sql).toMatch(/FOR UPDATE/);
    expect(sql).toMatch(/ON CONFLICT \(idempotency_key\) WHERE idempotency_key IS NOT NULL DO NOTHING/);
    expect(sql).toMatch(/IF v_rows = 0/);
  });
  it('writes ledger, subscription and audit row with real column names', () => {
    expect(sql).toMatch(/INSERT INTO public\.credit_ledger \(tenant_id, amount, balance_after, action, reference_id, idempotency_key, metadata\)/);
    expect(sql).toMatch(/UPDATE public\.subscriptions/);
    expect(sql).toMatch(/credits_balance = v_new_balance/);
    expect(sql).toMatch(/current_period_end = v_new_end/);
    expect(sql).toMatch(/INSERT INTO public\.audit_logs \(actor_id, actor_role, action, resource_type, resource_id, metadata\)/);
  });
  it('audit metadata holds no free-text note', () => {
    const audit = sql.slice(sql.indexOf('INSERT INTO public.audit_logs'));
    expect(audit.split('RETURN QUERY')[0]).not.toMatch(/p_note/);
  });
  it('env name is declared without a value', () => {
    expect(readFileSync(join(process.cwd(), '.env.example'), 'utf8')).toMatch(/^PLATFORM_OWNER_EMAILS=$/m);
  });
});

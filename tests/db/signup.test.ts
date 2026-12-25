import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { signupMerchant, normalizeEmail, type SignupClient } from '@/lib/auth/signup';

// Fake client mirroring the SQL semantics (one tenant per owner, rows created together).
function makeFake() {
  const users = new Map<string, string>(); // email -> id
  const tenants = new Map<string, string>(); // owner -> tenant id
  const members: string[] = [];
  const subs: string[] = [];
  const invites = new Map<string, string>(); // email -> tenant that invited it
  const joined = new Map<string, string>(); // user -> tenant
  let n = 0;
  const client: SignupClient = {
    async rpc(fn, args) {
      if (fn === 'auth_user_id_by_email') return { data: users.get(args.p_email as string) ?? null, error: null };
      const waiting = tenants.has(args.p_user_id as string) || joined.has(args.p_user_id as string) ? undefined : invites.get(args.p_email as string);
      if (fn === 'pending_invite') return { data: waiting ? [{ member_id: 'm1', shop: waiting }] : [], error: null };
      if (fn === 'join_invited_team') {
        if (waiting) joined.set(args.p_user_id as string, waiting);
        return { data: joined.get(args.p_user_id as string) ?? null, error: null };
      }
      if (fn === 'create_tenant_for_user') {
        const owner = args.p_user_id as string;
        let created = false;
        if (!tenants.has(owner)) {
          tenants.set(owner, `t${++n}`);
          created = true;
          members.push(owner);
          subs.push(tenants.get(owner)!);
        }
        return { data: [{ tenant_id: tenants.get(owner), created }], error: null };
      }
      return { data: null, error: { message: 'unknown' } };
    },
    auth: {
      admin: {
        async createUser({ email }) {
          if (users.has(email)) return { data: { user: null }, error: { message: 'exists' } };
          users.set(email, `u${users.size + 1}`);
          return { data: { user: { id: users.get(email)! } }, error: null };
        },
      },
    },
  };
  return { client, tenants, members, subs, invites };
}

describe('signupMerchant', () => {
  it('signing up twice with the same email creates one tenant', async () => {
    const f = makeFake();
    const a = await signupMerchant(f.client, 'Shop@Example.com');
    const b = await signupMerchant(f.client, ' shop@example.com ');
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.tenantId).toBe(a.tenantId);
    expect(f.tenants.size).toBe(1);
    expect(f.members).toHaveLength(1);
    expect(f.subs).toHaveLength(1);
  });

  it('an invite is only an offer until the person accepts it', async () => {
    const f = makeFake();
    f.invites.set('staff@example.com', 'shop-1');
    expect(await signupMerchant(f.client, 'Staff@example.com')).toMatchObject({ tenantId: null, invite: { shop: 'shop-1' } });
    expect(await signupMerchant(f.client, 'Staff@example.com', { accept: true })).toMatchObject({ tenantId: 'shop-1', created: false });
    expect(await signupMerchant(f.client, 'Staff@example.com')).toMatchObject({ tenantId: 'shop-1' });
    expect(f.tenants.size).toBe(0);
  });

  it('accepting twice at once never opens an empty shop', async () => {
    const f = makeFake();
    f.invites.set('staff@example.com', 'shop-1');
    const busy: SignupClient = { ...f.client, rpc: async (fn, args) => (fn === 'join_invited_team' ? { data: null, error: null } : f.client.rpc(fn, args)) };
    await expect(signupMerchant(busy, 'staff@example.com', { accept: true })).rejects.toThrow('busy');
    expect(f.tenants.size).toBe(0);
  });

  it('an invite never moves someone who already has a shop', async () => {
    const f = makeFake();
    const own = await signupMerchant(f.client, 'owner@example.com');
    f.invites.set('owner@example.com', 'someone-else');
    expect((await signupMerchant(f.client, 'owner@example.com')).tenantId).toBe(own.tenantId);
  });

  it('concurrent signups for one email create one tenant', async () => {
    const f = makeFake();
    const rs = await Promise.all([1, 2, 3].map(() => signupMerchant(f.client, 'a@b.co')));
    expect(new Set(rs.map((r) => r.tenantId)).size).toBe(1);
    expect(f.tenants.size).toBe(1);
  });

  it('different emails get different tenants', async () => {
    const f = makeFake();
    const a = await signupMerchant(f.client, 'a@b.co');
    const b = await signupMerchant(f.client, 'c@d.co');
    expect(a.tenantId).not.toBe(b.tenantId);
  });

  it('rejects invalid email and surfaces rpc errors without details', async () => {
    const f = makeFake();
    await expect(signupMerchant(f.client, 'nope')).rejects.toThrow('invalid email');
    const bad: SignupClient = { ...f.client, rpc: async () => ({ data: null, error: { message: 'secret detail', code: '42501' } }) };
    await expect(signupMerchant(bad, 'a@b.co')).rejects.toThrow(/\(42501\)/);
    await expect(signupMerchant(bad, 'a@b.co')).rejects.not.toThrow(/secret/);
  });

  it('never accepts a tenant id from input', () => {
    expect(signupMerchant.length).toBeLessThanOrEqual(3);
    expect(normalizeEmail('X@Y.com')).toBe('x@y.com');
    expect(normalizeEmail(42)).toBeNull();
  });
});

describe('20261224_signup_tenant.sql', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261224_signup_tenant.sql'), 'utf8');
  it('is a security definer function with pinned search_path', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.create_tenant_for_user/);
    expect(sql).toMatch(/SECURITY DEFINER\s+SET search_path = public/);
  });
  it('is only executable by service_role', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.create_tenant_for_user\(UUID, TEXT, TEXT\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.create_tenant_for_user\(UUID, TEXT, TEXT\) TO service_role/);
    expect(sql).not.toMatch(/TO (anon|authenticated|PUBLIC)/);
  });
  it('creates tenant, owner membership, 3-day trial subscription and is idempotent', () => {
    expect(sql).toMatch(/INSERT INTO public\.tenants/);
    expect(sql).toMatch(/'owner', 'active'/);
    expect(sql).toMatch(/INTERVAL '3 days'/);
    expect(sql).toMatch(/ON CONFLICT \(tenant_id, email\) DO NOTHING/);
    expect(sql).toMatch(/ON CONFLICT \(tenant_id\) DO NOTHING/);
    expect(sql).toMatch(/pg_advisory_xact_lock/);
    expect(sql).toMatch(/WHERE t\.owner_user_id = p_user_id/);
  });
});

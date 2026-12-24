import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getTenantContext } from '@/lib/auth/getTenantContext';

const state = vi.hoisted(() => ({
  configured: true,
  user: null as null | { id: string; email: string },
  cookies: {} as Record<string, string>,
}));
const members = vi.hoisted(() => [{ tenant_id: 't-own', user_id: 'u1', status: 'active', role: 'agent' }]);
const tenants = vi.hoisted(() => [{ id: 't-other', owner_user_id: 'u2' }]);

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (n in state.cookies ? { value: state.cookies[n] } : undefined) }),
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}));
vi.mock('@/lib/supabaseClient', () => ({
  isSupabaseConfigured: () => state.configured,
  supabaseAdmin: {
    from: (table: string) => {
      let rows: Record<string, unknown>[] = table === 'team_members' ? members : tenants;
      const q = {
        select: () => q,
        eq: (column: string, value: unknown) => {
          rows = rows.filter((r) => r[column] === value);
          return q;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null }),
      };
      return q;
    },
  },
}));

describe('getTenantContext', () => {
  beforeEach(() => {
    state.configured = true;
    state.user = { id: 'u1', email: 'a@example.com' };
    state.cookies = { 'sb-access-token': 'token' };
  });

  it('requires a signed-in user when Supabase is configured', async () => {
    state.user = null;
    await expect(getTenantContext()).rejects.toThrow('UNAUTHENTICATED');
    state.cookies = {};
    await expect(getTenantContext()).rejects.toThrow('UNAUTHENTICATED');
  });

  it('returns the member tenant', async () => {
    await expect(getTenantContext()).resolves.toMatchObject({ tenantId: 't-own', role: 'agent' });
  });

  it('rejects a selected tenant the user does not belong to', async () => {
    state.cookies.active_tenant_id = 't-other';
    await expect(getTenantContext()).rejects.toThrow('NO_TENANT');
    await expect(getTenantContext('t-other')).rejects.toThrow('NO_TENANT');
  });

  it('keeps the demo context only when Supabase is not configured', async () => {
    state.configured = false;
    state.user = null;
    state.cookies = {};
    await expect(getTenantContext()).resolves.toMatchObject({ tenantId: 'demo-tenant-id' });
  });
});

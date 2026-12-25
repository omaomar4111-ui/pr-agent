import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/auth/invite/route';
import { gate } from '@/lib/auth/gate';
import { PRIVATE_PATHS } from '@/lib/seo';
import { devMemoryStore } from '@/lib/rateLimit';

const h = vi.hoisted(() => ({
  user: null as { userId: string; email: string } | null,
  invites: [] as { member_id: string; shop: string }[],
  calls: [] as { fn: string; args: Record<string, unknown> }[],
}));
vi.mock('@/lib/admin/platformOwner', () => ({ getSessionUser: async () => h.user }));
vi.mock('@/lib/supabaseClient', () => ({
  isSupabaseConfigured: () => true,
  supabaseAdmin: {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      h.calls.push({ fn, args });
      if (fn === 'auth_user_id_by_email') return { data: 'u1', error: null };
      if (fn === 'pending_invite') return { data: h.invites.slice(0, 1), error: null };
      if (fn === 'join_invited_team') return { data: h.invites.shift() ? 'their-shop' : null, error: null };
      if (fn === 'decline_invite') { h.invites.shift(); return { data: null, error: null }; }
      return { data: [{ tenant_id: 'own-shop', created: true }], error: null };
    },
  },
}));

const url = 'http://localhost/api/auth/invite';
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request(url, { method: 'POST', headers: { host: 'localhost', origin: 'http://localhost', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
const get = () => GET(new Request(url, { headers: { host: 'localhost' } }));
const did = (fn: string) => h.calls.some((c) => c.fn === fn);
const changed = () => did('join_invited_team') || did('decline_invite') || did('create_tenant_for_user');

beforeEach(() => {
  devMemoryStore.reset();
  h.user = { userId: 'u1', email: 'Staff@Example.com' };
  h.invites = [{ member_id: 'm1', shop: 'محل أ' }];
  h.calls.length = 0;
});

describe('/api/auth/invite', () => {
  it('needs a session', async () => {
    h.user = null;
    expect((await get()).status).toBe(401);
    expect((await post({ memberId: 'm1', accept: true })).status).toBe(401);
    expect(h.calls).toHaveLength(0);
  });

  it('shows the waiting invite of the signed-in person, and changes nothing', async () => {
    expect(await (await get()).json()).toEqual({ invite: { memberId: 'm1', shop: 'محل أ' } });
    expect(h.calls[0]).toEqual({ fn: 'pending_invite', args: { p_user_id: 'u1', p_email: 'staff@example.com' } });
    h.invites = [];
    expect(await (await get()).json()).toEqual({ invite: null });
    expect(changed()).toBe(false);
  });

  it('refuses another site and non-JSON bodies', async () => {
    expect((await post({ memberId: 'm1', accept: true }, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await post({ memberId: 'm1', accept: true }, { 'content-type': 'text/plain' })).status).toBe(403);
    expect(changed()).toBe(false);
  });

  it('refuses an invite that is not the current one, and a missing choice', async () => {
    expect((await post({ memberId: 'other', accept: true })).status).toBe(409);
    expect((await post({ memberId: 'm1' })).status).toBe(400);
    expect(changed()).toBe(false);
  });

  it('accept joins the team', async () => {
    expect(await (await post({ memberId: 'm1', accept: true })).json()).toEqual({ next: '/dashboard' });
    expect(did('join_invited_team')).toBe(true);
    expect(did('create_tenant_for_user')).toBe(false);
  });

  it('decline revokes it and opens an own shop', async () => {
    expect(await (await post({ memberId: 'm1', accept: false })).json()).toEqual({ next: '/onboarding' });
    expect(h.calls.find((c) => c.fn === 'decline_invite')?.args).toEqual({ p_user_id: 'u1', p_email: 'staff@example.com', p_member_id: 'm1' });
    expect(did('create_tenant_for_user')).toBe(true);
    expect(did('join_invited_team')).toBe(true);
  });

  it('decline shows the next waiting invite', async () => {
    h.invites.push({ member_id: 'm2', shop: 'محل ب' });
    expect(await (await post({ memberId: 'm1', accept: false })).json()).toEqual({ next: '/join' });
    expect(did('create_tenant_for_user')).toBe(false);
  });

  it('is rate limited', async () => {
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await get()).status;
    expect(last).toBe(429);
  });
});

describe('/join page', () => {
  it('needs a session and is never indexed', () => {
    expect(gate(new NextRequest('http://localhost/join'))?.headers.get('location')).toBe('http://localhost/login');
    expect(PRIVATE_PATHS).toContain('/join');
    expect(readFileSync('src/app/join/page.tsx', 'utf8')).toMatch(/name="robots" content="noindex/);
  });
});

describe('20270106_invite_consent.sql', () => {
  const sql = () => readFileSync('supabase/migrations/20270106_invite_consent.sql', 'utf8');
  it.each(['pending_invite(UUID, TEXT)', 'decline_invite(UUID, TEXT, UUID)'])('%s is for the server only', (sig) => {
    expect(sql()).toContain(`REVOKE ALL ON FUNCTION public.${sig} FROM PUBLIC, anon, authenticated;`);
    expect(sql()).toContain(`GRANT EXECUTE ON FUNCTION public.${sig} TO service_role;`);
    expect(sql().match(/SECURITY DEFINER\s+SET search_path = public/g)).toHaveLength(2);
  });
});

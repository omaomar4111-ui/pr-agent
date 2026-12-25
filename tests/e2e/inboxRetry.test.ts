import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({ tenant: 'T1' as string | null, rows: [] as Array<Record<string, unknown>>, msgUpdates: [] as unknown[] }));

vi.mock('@/lib/apiAuth', () => ({
  sessionTenant: async () => (state.tenant ? { tenantId: state.tenant, role: 'agent', userId: 'u', email: 'e' } : null),
  unauthorized: () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }),
  forbidden: () => new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 }),
  canWrite: () => true,
}));
vi.mock('@/lib/supabaseClient', () => {
  const outbox = () => {
    const f: Record<string, unknown> = {};
    let patch: Record<string, unknown> | null = null;
    const q = {
      update: (p: Record<string, unknown>) => { patch = p; return q; },
      eq: (k: string, v: unknown) => { f[k] = v; return q; },
      or: () => { f.__notOptedOut = true; return q; },
      select: async () => {
        const hit = state.rows.filter((r) => Object.entries(f).every(([k, v]) => (k === '__notOptedOut' ? r.last_error !== 'opted_out' : r[k] === v)));
        hit.forEach((r) => Object.assign(r, patch));
        return { data: hit.map((r) => ({ id: r.id, message_id: r.message_id })), error: null };
      },
    };
    return q;
  };
  const messages = () => { const q = { update: (p: unknown) => { state.msgUpdates.push(p); return q; }, eq: async () => ({ error: null }) }; return q; };
  return { supabaseAdmin: { from: (t: string) => (t === 'outbox' ? outbox() : messages()) } };
});

import { POST } from '@/app/api/outbox/[id]/retry/route';

const call = (id: string, body?: unknown) =>
  POST(new Request('http://x', { method: 'POST', body: JSON.stringify(body ?? {}) }) as never, { params: Promise.resolve({ id }) });

beforeEach(() => {
  state.tenant = 'T1';
  state.msgUpdates = [];
  state.rows = [
    { id: 'o1', tenant_id: 'T1', status: 'dead', message_id: 'm1', last_error: 'provider_error', attempts: 5 },
    { id: 'o2', tenant_id: 'T2', status: 'dead', message_id: 'm2', last_error: 'provider_error', attempts: 5 },
    { id: 'o3', tenant_id: 'T1', status: 'sent', message_id: 'm3', last_error: null, attempts: 1 },
  ];
});

describe('POST /api/outbox/[id]/retry', () => {
  it('401 without session', async () => { state.tenant = null; expect((await call('o1')).status).toBe(401); });
  it('resets own dead row to retry', async () => {
    expect((await call('o1')).status).toBe(200);
    expect(state.rows[0]).toMatchObject({ status: 'retry', attempts: 0 });
    expect(state.msgUpdates).toEqual([{ status: 'queued' }]);
  });
  it('ignores tenantId in the body; other tenant row is 404', async () => {
    expect((await call('o2', { tenantId: 'T2', tenant_id: 'T2' })).status).toBe(404);
    expect(state.rows[1].status).toBe('dead');
  });
  it('only failed rows can be retried', async () => { expect((await call('o3')).status).toBe(404); });
});

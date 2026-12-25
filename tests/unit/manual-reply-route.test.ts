import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { NextRequest } from 'next/server';
import { POST } from '@/app/api/conversations/[id]/messages/route';

const h = vi.hoisted(() => ({
  ctx: vi.fn(),
  rpc: vi.fn(),
  owned: vi.fn(),
  eq: vi.fn(),
  drain: vi.fn(),
}));
vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => fn() }));
vi.mock('@/lib/auth/requireTenant', () => ({ requireTenant: h.ctx }));
vi.mock('@/lib/outbox/drain', () => ({ drainOutbox: h.drain }));
vi.mock('@/lib/supabaseClient', () => {
  const b = { select: () => b, eq: (c: string, v: unknown) => { h.eq(c, v); return b; }, maybeSingle: h.owned };
  return { supabaseAdmin: { from: () => b, rpc: h.rpc } };
});

const clientId = '3f2b8c1e-1111-4222-8333-944445555666';
const call = (body: unknown) =>
  POST(
    new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }) as NextRequest,
    { params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }) },
  );

beforeEach(() => {
  h.ctx.mockReset().mockResolvedValue({ tenantId: 't1', role: 'agent' });
  h.owned.mockReset().mockResolvedValue({ data: { id: '11111111-1111-4111-8111-111111111111' }, error: null });
  h.rpc.mockReset().mockResolvedValue({ data: [{ message_id: 'm9', result: 'queued' }], error: null });
  h.drain.mockReset().mockResolvedValue({});
  h.eq.mockReset();
});

describe('POST manual reply', () => {
  it('401 without a session, 403 for viewers', async () => {
    h.ctx.mockResolvedValueOnce(null);
    expect((await call({ text: 'hi', clientId })).status).toBe(401);
    h.ctx.mockResolvedValueOnce({ tenantId: 't1', role: 'viewer' });
    expect((await call({ text: 'hi', clientId })).status).toBe(403);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('400 for empty, too long or missing client id', async () => {
    for (const bad of [{ text: '  ', clientId }, { text: 'a'.repeat(4001), clientId }, { text: 'hi' }]) {
      expect((await call(bad)).status).toBe(400);
    }
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('404 when the conversation is not the tenant’s', async () => {
    h.owned.mockResolvedValueOnce({ data: null, error: null });
    expect((await call({ text: 'hi', clientId })).status).toBe(404);
    expect(h.eq).toHaveBeenCalledWith('tenant_id', 't1');
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('queues through the outbox RPC only (no credit RPCs) and drains', async () => {
    const res = await call({ text: ' أهلا ', clientId, tenantId: 'evil' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, messageId: 'm9' });
    expect(h.rpc.mock.calls).toEqual([
      ['enqueue_manual_reply', { p_tenant_id: 't1', p_conversation_id: '11111111-1111-4111-8111-111111111111', p_content: 'أهلا', p_client_id: clientId }],
    ]);
    expect(h.drain).toHaveBeenCalled();
  });

  it('maps refusals to errors and does not drain', async () => {
    for (const [result, status] of [['opted_out', 409], ['no_channel', 409], ['not_found', 404]] as const) {
      h.rpc.mockResolvedValueOnce({ data: [{ message_id: null, result }], error: null });
      const res = await call({ text: 'hi', clientId });
      expect(res.status).toBe(status);
      expect((await res.json()).error).toBe(result);
    }
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    expect((await call({ text: 'hi', clientId })).status).toBe(500);
    expect(h.drain).not.toHaveBeenCalled();
  });
});

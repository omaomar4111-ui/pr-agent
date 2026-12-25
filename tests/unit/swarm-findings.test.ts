/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as addProduct } from '@/app/api/products/route';
import { POST as onboard } from '@/app/api/merchant/onboarding/route';
import { PATCH as patchOrder } from '@/app/api/orders/route';
import { POST as extract } from '@/app/api/orders/extract/route';
import { POST as invite } from '@/app/api/settings/team/route';
import { PATCH as patchProfile } from '@/app/api/settings/profile/route';
import { GET as dashboard } from '@/app/api/dashboard/route';
import { GET as messages } from '@/app/api/conversations/[id]/messages/route';
import { logAudit } from '@/lib/audit';

const h = vi.hoisted(() => ({
  writes: [] as Array<{ table: string; row: any }>,
  orders: [] as any[],
  tables: {} as Record<string, any>,
  order: [] as any[],
  anon: vi.fn(),
}));
vi.mock('@/lib/auth/requireTenant', () => ({ requireTenant: async () => ({ tenantId: 't1', role: 'owner', email: 'a@example.com' }) }));
vi.mock('@/lib/supabaseClient', () => {
  const from = (table: string) => {
    let row: any = null;
    const res = () => (table in h.tables ? h.tables[table] : { data: row ? { id: 'x', ...row } : [], error: null, count: 0 });
    const b: any = {
      select: () => b, eq: () => b, neq: () => b, in: () => b, limit: () => b,
      order: (_c: string, o: any) => { h.order.push([table, o?.ascending]); return b; },
      insert: (p: any) => { row = p; h.writes.push({ table, row: p }); return b; },
      upsert: (p: any) => { row = p; h.writes.push({ table, row: p }); return b; },
      update: (p: any) => { row = p; h.writes.push({ table, row: p }); return b; },
      single: async () => res(), maybeSingle: async () => res(),
      then: (r: any) => Promise.resolve(res()).then(r),
    };
    return b;
  };
  return { isSupabaseConfigured: () => true, supabaseAdmin: { from }, supabase: { from: h.anon } };
});

const req = (body: unknown) => new Request('http://localhost/x', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }) as any;
const UUID = '3f2b8c1e-1111-4222-8333-944445555666';
beforeEach(() => { h.writes.length = 0; h.order.length = 0; h.tables = {}; vi.stubEnv('GEMINI_API_KEY', ''); });

describe('input is checked before it is stored', () => {
  it.each([
    ['negative price', addProduct, { name: 'x', price: -5 }],
    ['price too large', addProduct, { name: 'x', price: 1e30 }],
    ['name that is not text', addProduct, { name: { a: 1 }, price: 1 }],
    ['very long name', addProduct, { name: 'x'.repeat(5000), price: 1 }],
    ['broken JSON (product)', addProduct, '{'],
    ['broken JSON (onboarding)', onboard, '{'],
    ['negative shipping', onboard, { storeName: 'a', industry: 'gym', defaultShippingCost: -9 }],
    ['shipping that is not a number', onboard, { storeName: 'a', industry: 'gym', defaultShippingCost: 'abc' }],
    ['order id that is not an id', patchOrder, { orderId: 'zzz', status: 'confirmed' }],
    ['invite without a real email', invite, { email: 'notmail', role: 'agent' }],
    ['empty store name', patchProfile, { name: ' ' }],
  ])('%s -> 400', async (_n, handler: any, body) => {
    expect((await handler(req(body))).status).toBe(400);
    expect(h.writes).toEqual([]);
  });

  it('a conversation id that is not an id -> 404', async () => {
    expect((await messages(req({}), { params: Promise.resolve({ id: 'zzz' }) })).status).toBe(404);
  });
});

describe('orders taken from chat', () => {
  it('does not link a conversation of another store', async () => {
    h.tables = { conversations: { data: null, error: null } };
    const res = await extract(req({ message: 'هودي 01012345678', conversationId: UUID }));
    expect(res.status).toBe(404);
    expect(h.writes.filter((w) => w.table === 'orders')).toEqual([]);
  });

  it('does not report success when the order was not saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.tables = { orders: { data: null, error: { message: 'x' } } };
    expect((await extract(req({ message: 'هودي 01012345678' }))).status).toBe(500);
  });

  it('shows customer, phone and product on the dashboard', async () => {
    h.tables = { orders: { data: [{ id: 'o', status: 'pending', total_amount: 5, items: [], created_at: new Date().toISOString(), customers: null, customer_name: 'احمد', phone: '010', product: 'هودي', quantity: 2 }], error: null } };
    const o = (await (await dashboard()).json()).recentOrders[0];
    expect(o).toMatchObject({ customer: 'احمد', phone: '010', items: 'هودي × 2' });
  });
});

it('the inbox loads the newest messages of a long chat, oldest first', async () => {
  h.tables = { conversations: { data: { id: UUID }, error: null }, messages: { data: [{ id: 'new' }, { id: 'old' }], error: null } };
  const j = await (await messages(req({}), { params: Promise.resolve({ id: UUID }) })).json();
  expect(h.order).toContainEqual(['messages', false]);
  expect(j.messages.map((m: any) => m.id)).toEqual(['old', 'new']);
});

it('audit entries are written with the server client, which the table policy allows', async () => {
  await logAudit({ action: 'auth.otp_sent' });
  expect(h.writes.map((w) => w.table)).toEqual(['audit_logs']);
  expect(h.anon).not.toHaveBeenCalled();
});

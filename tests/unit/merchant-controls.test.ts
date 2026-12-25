/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DELETE, PATCH } from '@/app/api/products/route';
import { POST as onboard } from '@/app/api/merchant/onboarding/route';
import { GET as getAssistant, PATCH as patchAssistant } from '@/app/api/settings/assistant/route';
import { composeRules, parseRules } from '@/lib/ai/tone';
import { gate } from '@/lib/auth/gate';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/auth/session';

const h = vi.hoisted(() => ({ calls: [] as any[], role: 'owner', rows: {} as Record<string, any>, later: [] as (() => unknown)[], learn: vi.fn() }));
vi.mock('@/lib/catalog/store', () => ({ learnTrade: h.learn }));
vi.mock('@/lib/auth/requireTenant', () => ({ requireTenant: async () => ({ tenantId: 't1', role: h.role, email: 'a@example.com' }) }));
vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (f: () => unknown) => { h.later.push(f); } }));
vi.mock('@/lib/web/store', () => ({ ensureWebConnection: async () => ({ id: 'c1' }) }));
vi.mock('@/lib/supabaseClient', () => ({
  isSupabaseConfigured: () => true,
  supabaseAdmin: {
    from: (table: string) => {
      const call: any = { table, eq: {} };
      h.calls.push(call);
      const res = () => ({ data: h.rows[table] ?? null, error: null });
      const b: any = {
        select: () => b,
        update: (v: any) => { call.op = 'update'; call.v = v; return b; },
        upsert: (v: any) => { call.op = 'upsert'; call.v = v; return b; },
        delete: () => { call.op = 'delete'; return b; },
        eq: (k: string, v: any) => { call.eq[k] = v; return b; },
        maybeSingle: async () => res(),
        then: (r: any) => Promise.resolve(res()).then(r),
      };
      return b;
    },
  },
}));

const ID = '3f2b8c1e-1111-4222-8333-944445555666';
const req = (body: unknown, url = 'http://localhost/x') => new Request(url, { method: 'POST', body: JSON.stringify(body) }) as any;
beforeEach(() => { h.calls.length = 0; h.role = 'owner'; h.rows = {}; h.later.length = 0; h.learn.mockReset(); });

describe('editing a product', () => {
  it("changes only the merchant's own product", async () => {
    h.rows.products = { id: ID, name: 'x', price: 9, in_stock: false };
    const res = await PATCH(req({ id: ID, name: 'x', price: 9, inStock: false }));
    expect(res.status).toBe(200);
    expect(h.calls[0]).toMatchObject({ op: 'update', eq: { id: ID, tenant_id: 't1' }, v: { price: 9, in_stock: false } });
  });
  it('answers 404 for a product that is not theirs', async () => {
    expect((await PATCH(req({ id: ID, name: 'x', price: 9 }))).status).toBe(404);
    expect((await DELETE(req(null, `http://localhost/x?id=${ID}`))).status).toBe(404);
  });
  it('keeps a blank description blank, so the answers stay live', async () => {
    h.rows.products = { id: ID, name: 'x', price: 9 };
    await PATCH(req({ id: ID, name: 'x', price: 9, description: ' ', details: { answers: [{ q: 'المدة؟', a: ['ساعة'] }] } }));
    expect(h.calls[0].v.description).toBe('');
  });
  it('refuses a bad price and a viewer', async () => {
    expect((await PATCH(req({ id: ID, name: 'x', price: -1 }))).status).toBe(400);
    h.role = 'viewer';
    expect((await DELETE(req(null, `http://localhost/x?id=${ID}`))).status).toBe(403);
  });
});

describe('assistant settings', () => {
  it('keeps tone and instructions apart', () => {
    expect(parseRules(composeRules('formal_arabic', 'الاستبدال خلال 14 يوم'))).toEqual({ tone: 'formal_arabic', instructions: 'الاستبدال خلال 14 يوم' });
    expect(parseRules('كلام قديم')).toEqual({ tone: 'friendly_egyptian', instructions: 'كلام قديم' });
  });
  it('turns the web chat off and on', async () => {
    const body = { industry: 'gym', tone: 'friendly_egyptian', instructions: '', shippingPolicy: '', paymentPolicy: 'كاش', webChatEnabled: false };
    expect((await patchAssistant(req(body))).status).toBe(200);
    expect(h.calls.find((c) => c.table === 'channel_connections')).toMatchObject({ v: { status: 'disconnected' }, eq: { id: 'c1' } });
    expect(h.calls.find((c) => c.table === 'tenant_settings' && c.op === 'upsert').v).toMatchObject({ tenant_id: 't1', payment_policy: 'كاش' });
  });
  it('refuses an unknown industry or tone', async () => {
    expect((await patchAssistant(req({ industry: 'zzz', tone: 'friendly_egyptian' }))).status).toBe(400);
    expect((await patchAssistant(req({ industry: 'gym', tone: 'zzz' }))).status).toBe(400);
  });
  it('saves and reads back a trade that is not in the list', async () => {
    const body = { industry: 'general', customIndustry: 'محل ورد', tone: 'friendly_egyptian', instructions: '', shippingPolicy: '', paymentPolicy: '' };
    expect((await patchAssistant(req(body))).status).toBe(200);
    h.rows.tenant_settings = h.calls.find((c) => c.table === 'tenant_settings' && c.op === 'upsert').v;
    expect((await (await getAssistant()).json()).assistant).toMatchObject({ industry: 'general', customIndustry: 'محل ورد' });
    expect((await patchAssistant(req({ ...body, customIndustry: 'x'.repeat(101) }))).status).toBe(400);
  });
  it.each([
    ['settings', (t: string) => patchAssistant(req({ industry: 'general', customIndustry: t, tone: 'friendly_egyptian' }))],
    ['onboarding', (t: string) => onboard(req({ storeName: 'محل', industry: 'general', customIndustry: t }))],
  ])('%s learns a trade only when it changed', async (_n, save) => {
    h.rows.tenant_settings = { industry: 'محل ورد' };
    expect((await save('محل ورد')).status).toBe(200);
    expect(h.later).toHaveLength(0);
    expect((await save('محل عطور')).status).toBe(200);
    await Promise.all(h.later.map((f) => f()));
    expect(h.learn.mock.calls.map((c) => c.slice(1))).toEqual([['t1', 'محل عطور']]);
  });
  it('reads as on before the first visitor', async () => {
    expect((await (await getAssistant()).json()).assistant.webChatEnabled).toBe(true);
  });
});

describe('merchant pages need a session', () => {
  const jwt = (exp: number) => `x.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.x`;
  const at = (path: string, cookies: Record<string, string> = {}) => {
    const r = new NextRequest('http://localhost' + path);
    for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
    return r;
  };
  it.each(['/onboarding', '/dashboard', '/inbox', '/settings', '/catalog', '/channels'])('%s goes to login', (p) => {
    expect(gate(at(p))?.headers.get('location')).toBe('http://localhost/login');
  });
  it('leaves public pages, APIs and signed-in merchants alone', () => {
    for (const p of ['/', '/login', '/pricing', '/c/shop', '/api/products', '/help']) expect(gate(at(p))).toBeNull();
    expect(gate(at('/dashboard', { [ACCESS_COOKIE]: jwt(Date.now() / 1000 + 999) }))).toBeNull();
  });
  it('an expired session goes to login, unless it can still be refreshed', () => {
    const old = { [ACCESS_COOKIE]: jwt(1) };
    expect(gate(at('/dashboard', old))).not.toBeNull();
    expect(gate(at('/dashboard', { ...old, [REFRESH_COOKIE]: 'r' }))).toBeNull();
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any */
// Core Loop end to end with injected fakes: no network, no real DB, no secrets.
// signed webhook -> processInbound -> generateReply -> outbox -> drainOutbox send -> order -> receipt -> confirm.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createHmac } from 'node:crypto';
import { handleInbound } from '@/lib/channels/whatsappWebhook';
import { cloudApiProvider } from '@/lib/channels/cloudApi';
import { createProcessInbound } from '@/lib/inbound/processInbound';
import { createGenerateReply, HANDOFF_TEXT } from '@/lib/ai/generateReply';
import { createDrainOutbox } from '@/lib/outbox/drain';
import { applyOptOut } from '@/lib/outbox/optOut';
import { verifyPayment, type DbClient, type OcrResult } from '@/lib/payments/verifyPayment';
import { priceItems } from '@/lib/orders/pricing';
import type { ChannelConnection } from '@/lib/channels/types';

type Row = Record<string, any>;
const TEST_SECRET = 'test-app-secret-not-real';
const UNIQUE: Record<string, string[]> = {
  messages: ['connection_id', 'provider_message_id'],
  payments: ['tenant_id', 'transaction_reference'],
};

/** In-memory Postgres stand-in: filters, unique indexes (23505), upsert, and the two RPCs mirroring the SQL. */
function createFakeDb() {
  const t: Record<string, Row[]> = { customers: [], conversations: [], messages: [], audit_logs: [], outbox: [], orders: [], payments: [] };
  let seq = 0;
  const from = (table: string) => {
    let op: 'select' | 'insert' | 'upsert' | 'update' = 'select';
    let payload: any = null, conflict: string[] = [], returning = false, desc = false, lim: number | null = null;
    const f: Array<[string, unknown]> = [];
    const ins: Array<[string, unknown[]]> = [];
    const match = (r: Row) => f.every(([c, v]) => r[c] === v) && ins.every(([c, vs]) => vs.includes(r[c]));
    const add = (row: Row) => {
      const cols = UNIQUE[table];
      if (cols && cols.every((c) => row[c] != null) && t[table].some((r) => cols.every((c) => r[c] === row[c]))) return { code: '23505' };
      const defaults: Row = table === 'conversations' ? { needs_human: false, ai_enabled: true } : table === 'customers' ? { opted_out: false } : {};
      const full = { ...defaults, id: `${table}-${++seq}`, seq, ...row };
      t[table].push(full);
      return full;
    };
    const exec = (): { data: any; error: any } => {
      if (op === 'update') { t[table].filter(match).forEach((r) => Object.assign(r, payload)); return { data: null, error: null }; }
      if (op === 'insert' || op === 'upsert') {
        const out: Row[] = [];
        for (const row of [].concat(payload)) {
          if (op === 'upsert') {
            const hit = t[table].find((r) => conflict.every((c) => r[c] === (row as Row)[c]));
            if (hit) { out.push(hit); continue; }
          }
          const r = add(row as Row);
          if ((r as Row).code) return { data: null, error: r };
          out.push(r as Row);
        }
        return { data: returning ? out : null, error: null };
      }
      let rows = t[table].filter(match);
      if (desc) rows = [...rows].reverse();
      return { data: lim == null ? rows : rows.slice(0, lim), error: null };
    };
    const first = (r: { data: any; error: any }) => (r.error ? r : { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: null });
    const b: any = {
      select: () => { if (op !== 'select') returning = true; return b; },
      eq: (c: string, v: unknown) => { f.push([c, v]); return b; },
      in: (c: string, vs: unknown[]) => { ins.push([c, vs]); return b; },
      order: (_c: string, o?: { ascending?: boolean }) => { desc = o?.ascending === false; return b; },
      limit: (n: number) => { lim = n; return b; },
      insert: (p: any) => { op = 'insert'; payload = p; return b; },
      upsert: (p: any, o: { onConflict: string }) => { op = 'upsert'; payload = p; conflict = o.onConflict.split(','); return b; },
      update: (p: Row) => { op = 'update'; payload = p; return b; },
      maybeSingle: async () => first(exec()),
      single: async () => { const r = first(exec()); return r.data || r.error ? r : { data: null, error: { message: 'no row' } }; },
      then: (res: any, rej?: any) => Promise.resolve(exec()).then(res, rej),
    };
    return b;
  };
  const rpc = async (name: string, a: Row) => {
    if (name === 'enqueue_reply') {
      const key = `${a.p_kind}:${a.p_trigger_message_id}`;
      if (t.outbox.some((o) => o.idempotency_key === key)) return { data: [{ message_id: null, created: false }], error: null };
      const trig = t.messages.find((m) => m.id === a.p_trigger_message_id)!;
      const conv = t.conversations.find((c) => c.id === a.p_conversation_id)!;
      const cust = t.customers.find((c) => c.id === conv.customer_id)!;
      const msg = { id: `messages-${++seq}`, seq, conversation_id: conv.id, sender_type: 'ai', content: a.p_content, status: 'queued', reply_to_message_id: trig.id };
      t.messages.push(msg);
      t.outbox.push({
        id: `outbox-${++seq}`, tenant_id: a.p_tenant_id, connection_id: trig.connection_id, conversation_id: conv.id, message_id: msg.id,
        payload: { to: cust.platform_id, text: a.p_content, kind: a.p_kind }, status: 'pending', attempts: 0,
        next_attempt_at: new Date(0).toISOString(), idempotency_key: key,
      });
      if (a.p_kind === 'handoff') conv.needs_human = true;
      return { data: [{ message_id: msg.id, created: true }], error: null };
    }
    if (name === 'claim_outbox_batch') {
      const due = t.outbox.filter((o) => ['pending', 'retry'].includes(o.status) && new Date(o.next_attempt_at) <= new Date()).slice(0, a.p_limit);
      due.forEach((o) => { o.status = 'sending'; o.attempts += 1; });
      return { data: due.map((o) => ({ ...o })), error: null };
    }
    return { data: null, error: { message: 'unknown rpc' } };
  };
  return { client: { from, rpc } as any, t };
}

/** Fake credit ledger with reserve/commit/release semantics (idempotent per reservation id). */
function createCredits(balance: number) {
  const state = new Map<string, { amount: number; status: 'held' | 'committed' | 'released' }>();
  const s = {
    balance,
    count: (st: string) => [...state.values()].filter((v) => v.status === st).length,
    reserve: async (_t: string, amount: number, _a: string, id: string) => {
      if (state.has(id)) return { ok: true, balance: s.balance };
      if (s.balance < amount) return { ok: false, balance: s.balance, error: 'insufficient_credits' as const };
      s.balance -= amount; state.set(id, { amount, status: 'held' });
      return { ok: true, balance: s.balance };
    },
    commit: async (id: string) => { const r = state.get(id); if (r?.status === 'held') r.status = 'committed'; },
    release: async (id: string) => { const r = state.get(id); if (r?.status === 'held') { r.status = 'released'; s.balance += r.amount; } },
  };
  return s;
}

const connA: ChannelConnection = { id: 'conn-A', tenantId: 'tenant-A', provider: 'cloud_api', externalId: 'PNID_A', credentials: { accessToken: 'x' }, status: 'active' };
const connB: ChannelConnection = { id: 'conn-B', tenantId: 'tenant-B', provider: 'cloud_api', externalId: 'PNID_B', credentials: { accessToken: 'x' }, status: 'active' };

function waBody(o: { id: string; from?: string; type?: 'text' | 'image'; text?: string; phoneId?: string }) {
  const m: Row = { id: o.id, from: o.from ?? '201000000001', timestamp: '1766400000', type: o.type ?? 'text' };
  if ((o.type ?? 'text') === 'text') m.text = { body: o.text ?? '' }; else m.image = { id: 'media-1' };
  return JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: o.phoneId ?? 'PNID_A' }, contacts: [], messages: [m] } }] }] });
}
const sign = (raw: string) => 'sha256=' + createHmac('sha256', TEST_SECRET).update(raw).digest('hex');

function harness(opts: { balance?: number; llm?: string } = {}) {
  const fx = createFakeDb();
  const credits = createCredits(opts.balance ?? 10);
  const llm = vi.fn(async () => opts.llm ?? 'أهلا بيك، تحب تطلب إيه؟');
  const send = vi.fn(async () => ({ ok: true, providerMessageId: 'wamid.out', retryable: false }));
  const conns = [connA, connB];
  const gen = createGenerateReply({
    client: fx.client, reserveCredits: credits.reserve as any, releaseCredits: credits.release,
    buildSystemPrompt: async () => 'sys', llm,
  });
  const processInbound = createProcessInbound({
    client: fx.client,
    resolve: async (p, ext) => conns.find((c) => c.provider === p && c.externalId === ext) ?? null,
    enqueueReply: async ({ conversationId, messageId }) => { await gen(conversationId, messageId); },
    recordContact: async () => ({ status: 'ok' as const, isNew: true, activeCount: 1, maxContacts: 100, usageWarning: false }),
    optOut: (customerId) => applyOptOut(fx.client, customerId, credits.release),
  });
  const drain = createDrainOutbox({
    client: fx.client, getConnection: async (id) => conns.find((c) => c.id === id) ?? null,
    providers: { cloud_api: { send }, evolution: { send } }, commitCredits: credits.commit, releaseCredits: credits.release,
  });
  let pending: Promise<unknown> = Promise.resolve();
  const ctl = { autoDrain: true };
  const post = async (raw: string) => {
    const req = new Request('https://example.test/api/webhooks/whatsapp', { method: 'POST', headers: { 'x-hub-signature-256': sign(raw) }, body: raw });
    const res = await handleInbound(req, {
      provider: cloudApiProvider, processInbound, verifyToken: () => 'v',
      afterProcess: () => { if (ctl.autoDrain) pending = drain({ limit: 10 }); },
    });
    await pending;
    return res;
  };
  const inboundOf = (kind: string) => fx.t.messages.filter((m) => m.sender_type === 'customer' && m.kind === kind);
  const outbound = () => fx.t.messages.filter((m) => m.sender_type === 'ai');
  return { fx, credits, llm, send, drain, post, ctl, inboundOf, outbound };
}

beforeAll(() => { vi.stubEnv('META_APP_SECRET', TEST_SECRET); });
afterAll(() => { vi.unstubAllEnvs(); });

describe('core loop', () => {
  it('webhook -> reply -> sent -> order -> receipt -> confirmed', async () => {
    const h = harness();
    // 1. inbound text: stored, AI reply generated, drained and sent (afterProcess)
    expect((await h.post(waBody({ id: 'wamid.1', text: 'عايز هودي' }))).status).toBe(200);
    expect(h.inboundOf('text')).toHaveLength(1);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][1]).toMatchObject({ to: '201000000001', text: 'أهلا بيك، تحب تطلب إيه؟', idempotencyKey: 'reply:messages-3' });
    expect(h.outbound()).toHaveLength(1);
    expect(h.outbound()[0].status).toBe('sent');
    expect(h.fx.t.outbox[0].status).toBe('sent');
    expect(h.credits.count('committed')).toBe(1);

    // 2. order extract (pricing from the tenant's products only), stored for the same tenant
    const priced = priceItems([{ id: 'p1', name: 'هودي', price: 700 }], [{ name: 'هودي', quantity: 2 }]);
    expect(priced).toMatchObject({ total: 1400, needsReview: false });
    const order = (await h.fx.client.from('orders').insert({ tenant_id: 'tenant-A', total_amount: priced.total, status: 'pending' }).select().single()).data;

    // 3. receipt image arrives: stored, no AI reply, flagged for a human
    expect((await h.post(waBody({ id: 'wamid.2', type: 'image' }))).status).toBe(200);
    expect(h.inboundOf('image')).toHaveLength(1);
    expect(h.fx.t.conversations[0].needs_human).toBe(true);
    expect(h.send).toHaveBeenCalledTimes(1);

    // 4. payment verified -> order confirmed (2 credits)
    const ocr = vi.fn(async (): Promise<OcrResult> => ({ isValid: true, paymentPlatform: 'INSTAPAY', amount: 1400, transactionReference: 'REF-1', confidenceScore: 0.95, tamperingFlags: [] }));
    const out = await verifyPayment(
      { db: h.fx.client as unknown as DbClient, reserve: h.credits.reserve, commit: h.credits.commit, release: h.credits.release, ocr },
      { tenantId: 'tenant-A', orderId: order.id, imageBase64: 'img' },
    );
    expect(out.status).toBe('verified');
    expect(h.fx.t.orders[0]).toMatchObject({ status: 'confirmed', payment_verified: true });
    expect(h.credits.count('committed')).toBe(2);
    expect(h.credits.balance).toBe(7);
  });

  it('review focus 1: duplicate webhook delivery -> one reply, one credit', async () => {
    const h = harness();
    const raw = waBody({ id: 'wamid.dup', text: 'سعر الهودي؟' });
    expect((await h.post(raw)).status).toBe(200);
    expect((await h.post(raw)).status).toBe(200);
    expect(h.inboundOf('text')).toHaveLength(1);
    expect(h.outbound()).toHaveLength(1);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.llm).toHaveBeenCalledTimes(1);
    expect(h.credits.balance).toBe(9);
    expect(h.credits.count('committed')).toBe(1);
  });

  it('review focus 2: no credits -> handoff message, no LLM call, no charge', async () => {
    const h = harness({ balance: 0 });
    expect((await h.post(waBody({ id: 'wamid.nc', text: 'ازيك' }))).status).toBe(200);
    expect(h.llm).not.toHaveBeenCalled();
    expect(h.fx.t.conversations[0].needs_human).toBe(true);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.send.mock.calls[0][1]).toMatchObject({ text: HANDOFF_TEXT, idempotencyKey: 'handoff:messages-3' });
    expect(h.credits.balance).toBe(0);
    expect(h.credits.count('committed')).toBe(0);
  });

  it('review focus 3: opt-out stop cancels the pending reply and nothing is sent', async () => {
    const h = harness();
    // a reply is queued but the worker has not run yet, then the customer writes "stop"
    h.ctl.autoDrain = false;
    await h.post(waBody({ id: 'wamid.a', text: 'hello' }));
    expect(h.fx.t.outbox).toHaveLength(1);
    expect(h.credits.count('held')).toBe(1);
    await h.post(waBody({ id: 'wamid.b', text: 'STOP' }));
    expect(h.fx.t.customers[0].opted_out).toBe(true);
    expect(h.fx.t.outbox[0]).toMatchObject({ status: 'dead', last_error: 'opted_out' });
    expect(h.credits.count('released')).toBe(1);
    expect(h.credits.balance).toBe(10);
    expect(await h.drain({ limit: 10 })).toEqual({ sent: 0, retried: 0, dead: 0 });
    expect(h.send).not.toHaveBeenCalled();
  });

  it('review focus 3b: a lone stop word is never answered', async () => {
    const h = harness();
    await h.post(waBody({ id: 'wamid.s', text: 'ايقاف' }));
    expect(h.fx.t.customers[0].opted_out).toBe(true);
    expect(h.outbound()).toHaveLength(0);
    expect(h.send).not.toHaveBeenCalled();
    expect(h.llm).not.toHaveBeenCalled();
  });

  it('review focus 4: order of another tenant is rejected (no OCR, no credits)', async () => {
    const h = harness();
    await h.fx.client.from('orders').insert({ tenant_id: 'tenant-B', total_amount: 650, status: 'pending' });
    const ocr = vi.fn();
    const out = await verifyPayment(
      { db: h.fx.client as unknown as DbClient, reserve: h.credits.reserve, commit: h.credits.commit, release: h.credits.release, ocr },
      { tenantId: 'tenant-A', orderId: h.fx.t.orders[0].id, imageBase64: 'img' },
    );
    expect(out).toEqual({ status: 'rejected', reason: 'order_not_found' });
    expect(ocr).not.toHaveBeenCalled();
    expect(h.credits.balance).toBe(10);
    expect(h.fx.t.orders[0].status).toBe('pending');
  });

  it('review focus 5: the same receipt twice -> second rejected, order stays confirmed once', async () => {
    const h = harness();
    await h.fx.client.from('orders').insert([
      { tenant_id: 'tenant-A', total_amount: 650, status: 'pending' },
      { tenant_id: 'tenant-A', total_amount: 650, status: 'pending' },
    ]);
    const ocr = async (): Promise<OcrResult> => ({ isValid: true, paymentPlatform: 'INSTAPAY', amount: 650, transactionReference: 'REF-DUP', confidenceScore: 0.95, tamperingFlags: [] });
    const deps = { db: h.fx.client as unknown as DbClient, reserve: h.credits.reserve, commit: h.credits.commit, release: h.credits.release, ocr };
    expect((await verifyPayment(deps, { tenantId: 'tenant-A', orderId: h.fx.t.orders[0].id, imageBase64: 'a' })).status).toBe('verified');
    expect(await verifyPayment(deps, { tenantId: 'tenant-A', orderId: h.fx.t.orders[1].id, imageBase64: 'b' })).toEqual({ status: 'rejected', reason: 'duplicate_reference' });
    expect(h.fx.t.payments).toHaveLength(1);
    expect(h.fx.t.orders[1].status).toBe('pending');
  });

  it('unknown channel number is dropped and audited, never attributed to a tenant', async () => {
    const h = harness();
    expect((await h.post(waBody({ id: 'wamid.x', text: 'hi', phoneId: 'UNKNOWN' }))).status).toBe(200);
    expect(h.fx.t.messages).toHaveLength(0);
    expect(h.fx.t.audit_logs[0].metadata).toMatchObject({ reason: 'unknown_channel' });
    expect(h.send).not.toHaveBeenCalled();
  });
});

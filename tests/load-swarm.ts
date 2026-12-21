/* eslint-disable @typescript-eslint/no-explicit-any */
// Core Loop load harness (M3-T03). In-process: signed webhook -> handleInbound -> processInbound -> generateReply
// -> outbox -> drainOutbox -> ChannelProvider.send. Fake DB/credits/LLM/provider; no network, no secrets.
// Time is compressed: 1 simulated second = `msPerSimSecond` real ms. Latencies are reported in simulated ms.
import { createHmac } from 'node:crypto';
import { handleInbound } from '@/lib/channels/whatsappWebhook';
import { cloudApiProvider } from '@/lib/channels/cloudApi';
import { createProcessInbound } from '@/lib/inbound/processInbound';
import { createGenerateReply } from '@/lib/ai/generateReply';
import { createDrainOutbox } from '@/lib/outbox/drain';
import { applyOptOut } from '@/lib/outbox/optOut';
import type { ChannelConnection } from '@/lib/channels/types';
import { createFakeDb, createCredits } from './helpers/fakes';

export interface LoadOptions {
  tenants: number;
  msgsPerSecPerTenant: number;
  simSeconds: number;
  msPerSimSecond: number;
  llmLatencySimMs: number;
  llmJitterSimMs: number;
  sendLatencySimMs: number;
  duplicateRate: number; // share of messages redelivered (1-2 extra deliveries)
  customersPerTenant: number;
  seed: number;
}
export const FULL: LoadOptions = { tenants: 10, msgsPerSecPerTenant: 1, simSeconds: 30, msPerSimSecond: 50, llmLatencySimMs: 2000, llmJitterSimMs: 1500, sendLatencySimMs: 300, duplicateRate: 0.25, customersPerTenant: 5, seed: 7 };
export const SHORT: LoadOptions = { ...FULL, simSeconds: 4, msPerSimSecond: 25 };

export interface LoadResult {
  tenants: number; simSeconds: number; deliveries: number; uniqueInbound: number; duplicateDeliveries: number;
  llmCalls: number; sendCalls: number; sent: number; duplicateSends: number; lost: number;
  p50Ms: number; p95Ms: number; maxMs: number; creditsCommitted: number; creditsHeld: number; wallMs: number;
}

const SECRET = 'test-app-secret-not-real';
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
function rng(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : 0; };

export async function runCoreLoad(o: LoadOptions): Promise<LoadResult> {
  const prev = process.env.META_APP_SECRET;
  process.env.META_APP_SECRET = SECRET;
  try { return await run(o); } finally { if (prev === undefined) delete process.env.META_APP_SECRET; else process.env.META_APP_SECRET = prev; }
}

async function run(o: LoadOptions): Promise<LoadResult> {
  const rand = rng(o.seed);
  const real = (simMs: number) => (simMs * o.msPerSimSecond) / 1000;
  const fx = createFakeDb();
  const credits = createCredits(1_000_000);
  const conns: ChannelConnection[] = Array.from({ length: o.tenants }, (_, i) => ({
    id: `conn-${i}`, tenantId: `tenant-${i}`, provider: 'cloud_api', externalId: `PNID_${i}`, credentials: { accessToken: 'x' }, status: 'active',
  }));
  let llmCalls = 0;
  const llm = async () => { llmCalls++; await sleep(real(o.llmLatencySimMs + rand() * o.llmJitterSimMs)); return 'أهلا بيك، تحب تطلب إيه؟'; };
  const sentAt = new Map<string, number>(); // idempotencyKey -> first send time
  let sendCalls = 0;
  const send = async (_c: unknown, msg: { idempotencyKey?: string }) => {
    sendCalls++;
    await sleep(real(o.sendLatencySimMs));
    const k = msg.idempotencyKey ?? '';
    if (!sentAt.has(k)) sentAt.set(k, performance.now());
    return { ok: true, providerMessageId: 'wamid.out', retryable: false };
  };
  const gen = createGenerateReply({
    client: fx.client, reserveCredits: credits.reserve as any, releaseCredits: credits.release, buildSystemPrompt: async () => 'sys', llm,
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
    providers: { cloud_api: { send }, evolution: { send } } as any, commitCredits: credits.commit, releaseCredits: credits.release,
  });
  const inflight: Promise<unknown>[] = [];
  const post = async (raw: string) => {
    const req = new Request('https://example.test/api/webhooks/whatsapp', {
      method: 'POST', headers: { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex') }, body: raw,
    });
    const res = await handleInbound(req, { provider: cloudApiProvider, processInbound, verifyToken: () => 'v', afterProcess: () => { inflight.push(drain({ limit: 10 })); } });
    if (res.status !== 200) throw new Error(`webhook status ${res.status}`);
  };
  const body = (id: string, from: string, ph: string) => JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: ph }, contacts: [], messages: [{ id, from, timestamp: '1766400000', type: 'text', text: { body: 'عايز هودي' } }] } }] }] });

  const receivedAt = new Map<string, number>(); // wamid -> first receive time
  let deliveries = 0, dupDeliveries = 0;
  const t0 = performance.now();
  const tasks: Promise<void>[] = [];
  const perTenant = Math.round(o.simSeconds * o.msgsPerSecPerTenant);
  const gap = real(1000 / o.msgsPerSecPerTenant);
  for (let t = 0; t < o.tenants; t++) {
    tasks.push((async () => {
      for (let n = 0; n < perTenant; n++) {
        const id = `wamid.${t}.${n}`;
        const raw = body(id, `2010000${String(t).padStart(2, '0')}${n % o.customersPerTenant}`, `PNID_${t}`);
        receivedAt.set(id, performance.now());
        deliveries++;
        inflight.push(post(raw));
        if (rand() < o.duplicateRate) { // Meta redelivery: concurrent and/or later
          const extra = 1 + Math.floor(rand() * 2);
          for (let d = 0; d < extra; d++) { deliveries++; dupDeliveries++; inflight.push(sleep(real(rand() * 1500)).then(() => post(raw))); }
        }
        await sleep(gap);
      }
    })());
  }
  await Promise.all(tasks);
  // settle: webhooks, then drains; the cron sweeper is modelled by draining until the outbox is empty
  for (let i = 0; i < 200; i++) {
    await Promise.all(inflight.splice(0));
    const open = fx.t.outbox.some((r) => ['pending', 'retry', 'sending'].includes(r.status));
    if (!open) break;
    inflight.push(drain({ limit: 10 }));
    await sleep(real(200));
  }
  await Promise.all(inflight.splice(0));
  const wallMs = performance.now() - t0;

  // verdicts
  const inbound = fx.t.messages.filter((m) => m.sender_type === 'customer');
  const lat: number[] = [];
  let lost = 0;
  for (const m of inbound) {
    const replies = fx.t.outbox.filter((r) => r.idempotency_key === `reply:${m.id}`);
    const key = `reply:${m.id}`;
    const at = sentAt.get(key);
    if (replies.length !== 1 || replies[0].status !== 'sent' || at === undefined) { lost++; continue; }
    lat.push(((at - receivedAt.get(m.provider_message_id)!) * 1000) / o.msPerSimSecond);
  }
  const sent = fx.t.outbox.filter((r) => r.status === 'sent').length;
  return {
    tenants: o.tenants, simSeconds: o.simSeconds, deliveries, uniqueInbound: inbound.length, duplicateDeliveries: dupDeliveries,
    llmCalls, sendCalls, sent, duplicateSends: sendCalls - sentAt.size, lost: lost + (perTenant * o.tenants - inbound.length),
    p50Ms: Math.round(pct(lat, 0.5)), p95Ms: Math.round(pct(lat, 0.95)), maxMs: Math.round(Math.max(0, ...lat)),
    creditsCommitted: credits.count('committed'), creditsHeld: credits.count('held'), wallMs: Math.round(wallMs),
  };
}

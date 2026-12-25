/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGenerateReply, HANDOFF_TEXT, ORDER_TEXT, RETRY_TEXT } from '@/lib/ai/generateReply';

type Row = Record<string, any>;

/** In-memory client: tables for reads + an enqueue_reply RPC mirroring the SQL (idempotent on kind:trigger). */
function fakeClient(opts: { aiEnabled?: boolean } = {}) {
  const t: Record<string, Row[]> = {
    conversations: [{ id: 'c1', tenant_id: 't1', ai_enabled: opts.aiEnabled ?? true, needs_human: false }],
    messages: [{ id: 'm1', conversation_id: 'c1', sender_type: 'customer', content: 'hi', created_at: '1' }],
  };
  const outbox: Row[] = [];
  const outbound: Row[] = [];
  const rpcCalls: Row[] = [];
  const from = (table: string) => {
    const f: Array<[string, unknown]> = [];
    const b: any = {
      select: () => b, order: () => b, limit: () => b,
      eq: (c: string, v: unknown) => { f.push([c, v]); return b; },
      maybeSingle: async () => ({ data: t[table].find((r) => f.every(([c, v]) => r[c] === v)) ?? null, error: null }),
      then: (res: any) => res({ data: t[table].filter((r) => f.every(([c, v]) => r[c] === v)), error: null }),
    };
    return b;
  };
  const rpc = async (name: string, args: Row) => {
    if (name !== 'enqueue_reply') return { data: null, error: { message: 'unknown rpc' } };
    rpcCalls.push(args);
    const key = `${args.p_kind}:${args.p_trigger_message_id}`;
    if (outbox.some((o) => o.idempotency_key === key)) return { data: [{ message_id: null, created: false }], error: null };
    const msg = { id: `o${outbound.length + 1}`, content: args.p_content };
    outbound.push(msg);
    t.messages.push({ id: msg.id, conversation_id: 'c1', reply_to_message_id: args.p_trigger_message_id });
    outbox.push({ idempotency_key: key, message_id: msg.id });
    if (args.p_kind === 'handoff') t.conversations[0].needs_human = true;
    return { data: [{ message_id: msg.id, created: true }], error: null };
  };
  return { client: { from, rpc }, outbox, outbound, rpcCalls, t };
}

function make(over: Partial<Record<string, any>> = {}, fx = fakeClient()) {
  const reserve = vi.fn(async () => ({ ok: true, balance: 9 }));
  const release = vi.fn(async () => {});
  const llm = vi.fn(async () => 'أهلا بيك');
  const gen = createGenerateReply({
    client: fx.client, reserveCredits: reserve, releaseCredits: release,
    buildSystemPrompt: async () => 'sys', llm, ...over,
  } as any);
  return { gen, reserve, release, llm, fx };
}

describe('generateReply', () => {
  it('skips when ai_enabled=false (no credits, no LLM)', async () => {
    const { gen, reserve, llm, fx } = make({}, fakeClient({ aiEnabled: false }));
    expect(await gen('c1', 'm1')).toEqual({ status: 'skipped' });
    expect(reserve).not.toHaveBeenCalled();
    expect(llm).not.toHaveBeenCalled();
    expect(fx.outbox).toHaveLength(0);
  });

  it('queues a reply with reservationId reply:<trigger>', async () => {
    const { gen, reserve, fx } = make();
    expect(await gen('c1', 'm1')).toEqual({ status: 'queued' });
    expect(reserve).toHaveBeenCalledWith('t1', 1, 'ai_reply', 'reply:m1');
    expect(fx.outbox).toHaveLength(1);
  });

  it('same trigger twice => one reply', async () => {
    const { gen, fx } = make();
    await gen('c1', 'm1');
    expect(await gen('c1', 'm1')).toEqual({ status: 'skipped' });
    expect(fx.outbox).toHaveLength(1);
  });

  it('no credits => no_credits + one handoff message, no LLM', async () => {
    const { gen, llm, fx } = make({ reserveCredits: vi.fn(async () => ({ ok: false, balance: 0, error: 'insufficient_credits' })) });
    expect(await gen('c1', 'm1')).toEqual({ status: 'no_credits' });
    expect(llm).not.toHaveBeenCalled();
    expect(fx.outbound.map((o) => o.content)).toEqual([HANDOFF_TEXT]);
    expect(fx.t.conversations[0].needs_human).toBe(true);
  });

  it('LLM throws => releaseCredits + needs_human + one fixed handoff', async () => {
    const { gen, release, fx } = make({ llm: vi.fn(async () => { throw new Error('boom'); }) });
    expect(await gen('c1', 'm1')).toEqual({ status: 'handoff' });
    expect(release).toHaveBeenCalledWith('reply:m1', expect.any(String));
    expect(fx.outbound.map((o) => o.content)).toEqual([RETRY_TEXT]);
    expect(fx.t.conversations[0].needs_human).toBe(true);
    expect(await gen('c1', 'm1')).toEqual({ status: 'skipped' });
    expect(fx.outbound).toHaveLength(1);
  });

  it('[HANDOVER] reply => handoff and credits released', async () => {
    const { gen, release } = make({ llm: vi.fn(async () => '[HANDOVER]') });
    expect(await gen('c1', 'm1')).toEqual({ status: 'handoff' });
    expect(release).toHaveBeenCalled();
  });

  const ORDER = '[ORDER]{"name":"سارة","items":[{"name":"بيتزا","quantity":1}],"details":""}[/ORDER]';
  it('a confirmed order is saved once and a person takes over', async () => {
    const saveOrder = vi.fn(async () => {});
    const { gen, fx } = make({ llm: vi.fn(async () => ORDER), saveOrder });
    expect(await gen('c1', 'm1')).toEqual({ status: 'handoff' });
    await gen('c1', 'm1');
    expect(saveOrder).toHaveBeenCalledTimes(1);
    expect(saveOrder).toHaveBeenCalledWith('t1', 'c1', 'm1', expect.objectContaining({ name: 'سارة' }));
    expect(fx.outbound.map((o) => o.content)).toEqual([ORDER_TEXT]);
  });
  it('an order that could not be saved, or read, still reaches a person and never shows the raw text', async () => {
    const failing = make({ llm: vi.fn(async () => ORDER), saveOrder: vi.fn(async () => { throw new Error('db'); }) });
    expect(await failing.gen('c1', 'm1')).toEqual({ status: 'handoff' });
    expect(failing.fx.outbound.map((o) => o.content)).toEqual([HANDOFF_TEXT]);
    const broken = make({ llm: vi.fn(async () => '[ORDER]{بايظ'), saveOrder: vi.fn() });
    expect(await broken.gen('c1', 'm1')).toEqual({ status: 'handoff' });
    expect(broken.fx.outbound.map((o) => o.content)).toEqual([HANDOFF_TEXT]);
  });

  it('enqueue RPC error => credits released and error rethrown', async () => {
    const fx = fakeClient();
    fx.client.rpc = async () => ({ data: null, error: { message: 'x' } });
    const { gen, release } = make({}, fx);
    await expect(gen('c1', 'm1')).rejects.toThrow();
    expect(release).toHaveBeenCalled();
  });
});

describe('generateReply source + migration', () => {
  it('generateReply.ts never calls fetch', () => {
    expect(readFileSync(join(process.cwd(), 'src/lib/ai/generateReply.ts'), 'utf8')).not.toMatch(/\bfetch\s*\(/);
  });
  const dir = join(process.cwd(), 'supabase', 'migrations');
  const f = readdirSync(dir).find((x) => x.endsWith('_outbox_generate_reply.sql'));
  const sql = f ? readFileSync(join(dir, f), 'utf8') : '';
  it('migration exists, idempotent, has outbox + claim + enqueue_reply', () => {
    expect(f).toBeTruthy();
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS outbox/i);
    expect(sql).toMatch(/idempotency_key\s+TEXT\s+NOT NULL\s+UNIQUE/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION claim_outbox_batch/i);
    expect(sql).toMatch(/FOR UPDATE SKIP LOCKED/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION enqueue_reply/i);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS opted_out/i);
    expect(sql).toMatch(/ALTER TABLE outbox ENABLE ROW LEVEL SECURITY/i);
    expect(sql).not.toMatch(/\bDROP TABLE\b/i);
    for (const m of sql.matchAll(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/gi)) throw new Error('non-idempotent index ' + m[0]);
  });
  it('functions pin search_path and are service-role only', () => {
    expect(sql.match(/SET search_path = public/gi)?.length).toBeGreaterThanOrEqual(2);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION enqueue_reply/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION enqueue_reply[^;]*service_role/i);
  });
});

describe('default enqueueReply', () => {
  it('swallows generateReply failures', async () => {
    vi.resetModules();
    vi.doMock('@/lib/ai/generateReply', () => ({ generateReply: async () => { throw new Error('x'); } }));
    const { defaultEnqueueReply } = await import('@/lib/inbound/processInbound');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(defaultEnqueueReply({ tenantId: 't', conversationId: 'c', messageId: 'm' })).resolves.toBeUndefined();
    expect(JSON.stringify(spy.mock.calls)).not.toMatch(/boom|text/);
    vi.doUnmock('@/lib/ai/generateReply');
  });
});

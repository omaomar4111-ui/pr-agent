/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createProcessInbound } from '@/lib/inbound/processInbound';
import type { ChannelConnection, InboundMessage } from '@/lib/channels/types';

type Row = Record<string, any>;

/** Minimal in-memory stand-in for the supabase query builder, with the unique constraints the migration adds. */
function fakeClient() {
  const t: Record<string, Row[]> = { customers: [], conversations: [], messages: [], audit_logs: [] };
  const uniques: Record<string, string[]> = {
    customers: ['tenant_id', 'platform', 'platform_id'],
    messages: ['connection_id', 'provider_message_id'],
  };
  let n = 0;
  const from = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let op: 'select' | 'insert' | 'upsert' | 'update' = 'select';
    let payload: Row = {};
    let opts: Row = {};
    const match = () => t[table].filter((r) => filters.every(([c, v]) => r[c] === v));
    const run = (): { data: Row | null; error: { code: string } | null } => {
      if (op === 'update') { match().forEach((r) => Object.assign(r, payload)); return { data: null, error: null }; }
      if (op === 'insert' || op === 'upsert') {
        const u = uniques[table];
        const dup = u ? t[table].find((r) => u.every((c) => r[c] === payload[c])) : undefined;
        if (dup) {
          if (op === 'upsert') { Object.assign(dup, payload); return { data: dup, error: null }; }
          return { data: null, error: { code: '23505' } };
        }
        const row = { id: `${table}-${++n}`, ...payload };
        t[table].push(row);
        return { data: row, error: null };
      }
      return { data: match()[0] ?? null, error: null };
    };
    const b: any = {
      select: () => b, order: () => b, limit: () => b,
      eq: (c: string, v: unknown) => { filters.push([c, v]); return b; },
      insert: (p: Row) => { op = 'insert'; payload = p; return b; },
      upsert: (p: Row, o: Row) => { op = 'upsert'; payload = p; opts = o; void opts; return b; },
      update: (p: Row) => { op = 'update'; payload = p; return b; },
      single: async () => run(),
      maybeSingle: async () => run(),
      then: (res: (v: unknown) => unknown) => Promise.resolve(run()).then(res),
    };
    return b;
  };
  const rpc = async (_name: string, a: Row) => {
    const open = t.conversations.find((c) => c.customer_id === a.p_customer_id && c.status === 'open');
    if (open) return { data: open.id, error: null };
    const row = { id: `conversations-${++n}`, tenant_id: a.p_tenant_id, customer_id: a.p_customer_id, channel: a.p_channel, status: 'open' };
    t.conversations.push(row);
    return { data: row.id, error: null };
  };
  return { client: { from, rpc } as any, t };
}

const conn = (tenantId: string, id = `conn-${tenantId}`): ChannelConnection => ({
  id, tenantId, provider: 'cloud_api', externalId: `ext-${tenantId}`, credentials: {}, status: 'active',
});
const msg = (o: Partial<InboundMessage> = {}): InboundMessage => ({
  providerMessageId: 'wamid.1', externalUserId: '201000000000', kind: 'text', text: 'hi',
  receivedAt: new Date(), channelExternalId: 'ext-A', ...o,
});

let fx: ReturnType<typeof fakeClient>;
let enqueue: ReturnType<typeof vi.fn>;
const resolve = async (_p: string, ext: string) => (ext === 'ext-A' ? conn('A') : ext === 'ext-B' ? conn('B') : null);
const make = () => createProcessInbound({ client: fx.client, resolve: resolve as any, enqueueReply: enqueue as any, recordContact: async () => ({ status: 'ok' as const, isNew: true, activeCount: 1, maxContacts: 100, usageWarning: false }) });

beforeEach(() => { fx = fakeClient(); enqueue = vi.fn(async () => {}); });

describe('processInbound', () => {
  it('same providerMessageId twice -> one row, duplicates:1, one enqueue', async () => {
    const p = make();
    expect(await p('cloud_api', [msg()])).toEqual({ accepted: 1, duplicates: 0, dropped: 0 });
    expect(await p('cloud_api', [msg()])).toEqual({ accepted: 0, duplicates: 1, dropped: 0 });
    expect(fx.t.messages).toHaveLength(1);
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('unknown channelExternalId -> dropped:1 and audit_logs row without content or phone', async () => {
    const r = await make()('cloud_api', [msg({ channelExternalId: 'nope', text: 'secret text' })]);
    expect(r).toEqual({ accepted: 0, duplicates: 0, dropped: 1 });
    expect(fx.t.messages).toHaveLength(0);
    expect(fx.t.audit_logs).toHaveLength(1);
    expect(fx.t.audit_logs[0].action).toBe('inbound.dropped');
    const dump = JSON.stringify(fx.t.audit_logs[0]);
    expect(dump).not.toContain('secret text');
    expect(dump).not.toContain('201000000000');
  });

  it('same customer number under two tenants -> two customers', async () => {
    const p = make();
    await p('cloud_api', [msg({ providerMessageId: 'a' }), msg({ providerMessageId: 'b', channelExternalId: 'ext-B' })]);
    expect(fx.t.customers).toHaveLength(2);
    expect(new Set(fx.t.customers.map((c) => c.tenant_id))).toEqual(new Set(['A', 'B']));
  });

  it('audio -> stored kind=audio, no enqueue, conversation needs_human', async () => {
    const r = await make()('cloud_api', [msg({ kind: 'audio', text: undefined, mediaRef: 'm1' })]);
    expect(r.accepted).toBe(1);
    expect(fx.t.messages[0].kind).toBe('audio');
    expect(enqueue).not.toHaveBeenCalled();
    expect(fx.t.conversations[0].needs_human).toBe(true);
  });

  it('text reuses the open conversation', async () => {
    const p = make();
    await p('cloud_api', [msg({ providerMessageId: 'a' }), msg({ providerMessageId: 'b' })]);
    expect(fx.t.conversations).toHaveLength(1);
    expect(fx.t.messages).toHaveLength(2);
  });

  it('moderated text is dropped and audited, not stored', async () => {
    const r = await make()('cloud_api', [msg({ text: 'احتيال' })]);
    expect(r.dropped).toBe(1);
    expect(fx.t.messages).toHaveLength(0);
    expect(fx.t.audit_logs[0].metadata.reason).toBe('abusive_language');
  });

  it('a bad caption is dropped like bad text', async () => {
    const r = await make()('cloud_api', [msg({ kind: 'image', text: 'احتيال', mediaRef: 'm1' })]);
    expect(r.dropped).toBe(1);
    expect(fx.t.messages).toHaveLength(0);
  });

  it('a stop word in a caption opts out and is not answered', async () => {
    const optOut = vi.fn(async () => {});
    const p = createProcessInbound({ client: fx.client, resolve: resolve as any, enqueueReply: enqueue as any, optOut, recordContact: async () => ({ status: 'ok' as const, isNew: true, activeCount: 1, maxContacts: 100, usageWarning: false }) });
    await p('cloud_api', [msg({ kind: 'image', text: 'stop', mediaRef: 'm1' })]);
    expect(optOut).toHaveBeenCalledTimes(1);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('a photo with words is answered and does not ask for a human', async () => {
    await make()('cloud_api', [msg({ kind: 'image', text: '(صورة)', mediaRef: 'm1' })]);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(fx.t.conversations[0].needs_human).toBeUndefined();
  });

  it('throws on DB error so the webhook returns 500', async () => {
    const bad = { from: () => { throw new Error('db down'); } } as any;
    const p = createProcessInbound({ client: bad, resolve: resolve as any, enqueueReply: enqueue as any, recordContact: async () => ({ status: 'ok' as const, isNew: true, activeCount: 1, maxContacts: 100, usageWarning: false }) });
    await expect(p('cloud_api', [msg()])).rejects.toThrow();
  });
});

describe('inbound migration', () => {
  const dir = join(process.cwd(), 'supabase', 'migrations');
  const f = readdirSync(dir).find((x) => x.endsWith('_inbound_pipeline.sql'));
  const sql = f ? readFileSync(join(dir, f), 'utf8') : '';
  it('exists and is idempotent', () => {
    expect(f).toBeTruthy();
    for (const stmt of sql.match(/^\s*(CREATE|ALTER) .*$/gim) ?? []) {
      expect(stmt).toMatch(/IF NOT EXISTS|ADD COLUMN IF NOT EXISTS/i);
    }
  });
  it('adds the columns and unique indexes', () => {
    expect(sql).toMatch(/UNIQUE INDEX IF NOT EXISTS[^;]*messages\s*\(connection_id,\s*provider_message_id\)/i);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS kind/i);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS needs_human/i);
    expect(sql).toMatch(/UNIQUE INDEX IF NOT EXISTS[^;]*customers\s*\(tenant_id,\s*platform,\s*platform_id\)/i);
  });
});

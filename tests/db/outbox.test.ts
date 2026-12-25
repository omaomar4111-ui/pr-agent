/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDrainOutbox, BACKOFF_MS } from '@/lib/outbox/drain';
import { isOptOutText, applyOptOut } from '@/lib/outbox/optOut';
import { createProcessInbound } from '@/lib/inbound/processInbound';
import type { ChannelConnection, SendResult } from '@/lib/channels/types';

type Row = Record<string, any>;
const NOW = new Date('2026-12-22T10:00:00Z');

/** In-memory client: tables + a claim_outbox_batch rpc mirroring the SQL (due rows -> sending, attempts+1, no double claim). */
function fakeClient(rows: Row[] = [], opts: { optedOut?: boolean } = {}) {
  const t: Record<string, Row[]> = {
    outbox: rows,
    messages: [{ id: 'msg1', status: 'queued' }],
    conversations: [{ id: 'c1', customer_id: 'cu1' }],
    customers: [{ id: 'cu1', opted_out: opts.optedOut ?? false }],
  };
  const from = (table: string) => {
    const f: Array<[string, unknown]> = [];
    const ins: Array<[string, unknown[]]> = [];
    let upd: Row | null = null;
    const match = () => t[table].filter((r) => f.every(([c, v]) => r[c] === v) && ins.every(([c, vs]) => vs.includes(r[c])));
    const b: any = {
      select: () => b,
      eq: (c: string, v: unknown) => { f.push([c, v]); return b; },
      in: (c: string, vs: unknown[]) => { ins.push([c, vs]); return b; },
      update: (p: Row) => { upd = p; return b; },
      maybeSingle: async () => ({ data: match()[0] ?? null, error: null }),
      then: (res: any) => {
        if (upd) { match().forEach((r) => Object.assign(r, upd)); return res({ data: null, error: null }); }
        return res({ data: match(), error: null });
      },
    };
    return b;
  };
  const rpc = async (name: string, args: Row) => {
    if (name !== 'claim_outbox_batch') return { data: null, error: { message: 'unknown' } };
    const due = t.outbox
      .filter((o) => ['pending', 'retry'].includes(o.status) && new Date(o.next_attempt_at) <= NOW)
      .slice(0, args.p_limit);
    due.forEach((o) => { o.status = 'sending'; o.attempts += 1; });
    return { data: due.map((o) => ({ ...o })), error: null };
  };
  return { client: { from, rpc } as any, t };
}

const row = (o: Row = {}): Row => ({
  id: 'o1', tenant_id: 't1', connection_id: 'conn1', conversation_id: 'c1', message_id: 'msg1',
  payload: { to: '201000000000', text: 'hello', kind: 'reply' }, status: 'pending', attempts: 0,
  next_attempt_at: '2026-12-22T09:00:00Z', idempotency_key: 'reply:trig1', ...o,
});
const conn: ChannelConnection = { id: 'conn1', tenantId: 't1', provider: 'cloud_api', externalId: 'x', credentials: {}, status: 'active' };

function make(fx: ReturnType<typeof fakeClient>, send: (...a: any[]) => Promise<SendResult>, c: ChannelConnection | null = conn) {
  const sendFn = vi.fn(send);
  const commit = vi.fn(async () => {});
  const release = vi.fn(async () => {});
  const drain = createDrainOutbox({
    client: fx.client,
    getConnection: async () => c,
    providers: { cloud_api: { send: sendFn } as any, evolution: { send: sendFn } as any, web: { send: sendFn } as any },
    commitCredits: commit, releaseCredits: release, now: () => NOW,
  });
  return { drain, sendFn, commit, release };
}

describe('drainOutbox', () => {
  it('success -> sent, message sent, commitCredits(reply:<trigger>)', async () => {
    const fx = fakeClient([row()]);
    const { drain, sendFn, commit, release } = make(fx, async () => ({ ok: true, providerMessageId: 'w1', retryable: false }));
    expect(await drain({ limit: 10 })).toEqual({ sent: 1, retried: 0, dead: 0 });
    expect(fx.t.outbox[0].status).toBe('sent');
    expect(fx.t.messages[0].status).toBe('sent');
    expect(commit).toHaveBeenCalledWith('reply:trig1');
    expect(release).not.toHaveBeenCalled();
    expect(sendFn.mock.calls[0][1]).toMatchObject({ to: '201000000000', text: 'hello', idempotencyKey: 'reply:trig1' });
  });

  it('handoff success has no credit reservation to commit', async () => {
    const fx = fakeClient([row({ idempotency_key: 'handoff:trig1', payload: { to: '2', text: 'x', kind: 'handoff' } })]);
    const { drain, commit } = make(fx, async () => ({ ok: true, retryable: false }));
    await drain({ limit: 10 });
    expect(commit).not.toHaveBeenCalled();
  });

  it('transient failure -> retry with backoff, then dead after 5 attempts with release', async () => {
    const fx = fakeClient([row()]);
    const { drain, release } = make(fx, async () => ({ ok: false, retryable: true, errorCode: 'provider_down', error: 'boom' }));
    expect(await drain({ limit: 10 })).toEqual({ sent: 0, retried: 1, dead: 0 });
    expect(fx.t.outbox[0].status).toBe('retry');
    expect(new Date(fx.t.outbox[0].next_attempt_at).getTime()).toBe(NOW.getTime() + BACKOFF_MS[0]);
    expect(release).not.toHaveBeenCalled();
    // 2nd..4th attempts follow the backoff table
    for (let i = 1; i < 4; i++) {
      fx.t.outbox[0].next_attempt_at = '2026-12-22T09:00:00Z';
      await drain({ limit: 10 });
      expect(new Date(fx.t.outbox[0].next_attempt_at).getTime()).toBe(NOW.getTime() + BACKOFF_MS[i]);
    }
    fx.t.outbox[0].next_attempt_at = '2026-12-22T09:00:00Z';
    expect(await drain({ limit: 10 })).toEqual({ sent: 0, retried: 0, dead: 1 });
    expect(fx.t.outbox[0].status).toBe('dead');
    expect(fx.t.outbox[0].attempts).toBe(5);
    expect(fx.t.messages[0].status).toBe('failed');
    expect(release).toHaveBeenCalledWith('reply:trig1', expect.any(String));
  });

  it.each(['window_closed', 'invalid_recipient'] as const)('%s -> dead immediately + release', async (code) => {
    const fx = fakeClient([row()]);
    const { drain, release } = make(fx, async () => ({ ok: false, retryable: false, errorCode: code, error: 'x' }));
    expect(await drain({ limit: 10 })).toEqual({ sent: 0, retried: 0, dead: 1 });
    expect(fx.t.outbox[0]).toMatchObject({ status: 'dead', last_error: code });
    expect(fx.t.messages[0].status).toBe('failed');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('a send that throws is treated as retryable', async () => {
    const fx = fakeClient([row()]);
    const { drain } = make(fx, async () => { throw new Error('net'); });
    expect(await drain({ limit: 10 })).toEqual({ sent: 0, retried: 1, dead: 0 });
  });

  it('two parallel workers never send the same row twice', async () => {
    const fx = fakeClient([row()]);
    const { drain, sendFn } = make(fx, async () => ({ ok: true, retryable: false }));
    const [a, b] = await Promise.all([drain({ limit: 10 }), drain({ limit: 10 })]);
    expect(a.sent + b.sent).toBe(1);
    expect(sendFn).toHaveBeenCalledTimes(1);
  });

  it('skips opted-out customers: dead opted_out, no send', async () => {
    const fx = fakeClient([row()], { optedOut: true });
    const { drain, sendFn, release } = make(fx, async () => ({ ok: true, retryable: false }));
    expect(await drain({ limit: 10 })).toEqual({ sent: 0, retried: 0, dead: 1 });
    expect(sendFn).not.toHaveBeenCalled();
    expect(fx.t.outbox[0]).toMatchObject({ status: 'dead', last_error: 'opted_out' });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('missing connection -> dead', async () => {
    const fx = fakeClient([row()]);
    const { drain, sendFn } = make(fx, async () => ({ ok: true, retryable: false }), null);
    expect(await drain({ limit: 10 })).toEqual({ sent: 0, retried: 0, dead: 1 });
    expect(sendFn).not.toHaveBeenCalled();
  });
});

describe('opt-out', () => {
  it('recognises stop words', () => {
    for (const s of ['stop', ' STOP ', 'Stop.', 'إيقاف', 'ايقاف', 'الغاء الاشتراك', 'إلغاء الاشتراك']) expect(isOptOutText(s)).toBe(true);
    for (const s of ['please stop sending', 'hello', '', 'وقف']) expect(isOptOutText(s)).toBe(false);
  });

  it('applyOptOut marks customer and kills only that customer pending rows', async () => {
    const fx = fakeClient([
      row(),
      row({ id: 'o2', idempotency_key: 'reply:trig2', status: 'retry' }),
      row({ id: 'o3', idempotency_key: 'reply:trig3', status: 'sent' }),
      row({ id: 'o4', idempotency_key: 'reply:trig4', conversation_id: 'c2' }),
    ]);
    fx.t.conversations.push({ id: 'c2', customer_id: 'other' });
    const release = vi.fn(async () => {});
    await applyOptOut(fx.client, 'cu1', release);
    expect(fx.t.customers[0].opted_out).toBe(true);
    expect(fx.t.outbox.map((o) => o.status)).toEqual(['dead', 'dead', 'sent', 'pending']);
    expect(fx.t.outbox[0].last_error).toBe('opted_out');
    expect(release).toHaveBeenCalledWith('reply:trig1', 'opted_out');
    expect(release).toHaveBeenCalledWith('reply:trig2', 'opted_out');
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('processInbound on "stop" opts out and does not enqueue a reply', async () => {
    const calls: string[] = [];
    const client = { from: () => { throw new Error('unused'); } } as any;
    const optOut = vi.fn(async () => { calls.push('optout'); });
    const enqueue = vi.fn(async () => {});
    // minimal client reuse: customers/conversations/messages upserts
    const t: Record<string, Row[]> = { customers: [], conversations: [], messages: [] };
    let n = 0;
    const from = (table: string) => {
      let payload: Row = {};
      const b: any = {
        select: () => b, order: () => b, limit: () => b, eq: () => b,
        insert: (p: Row) => { payload = p; return b; },
        upsert: (p: Row) => { payload = p; return b; },
        update: () => b,
        single: async () => { const r = { id: `${table}-${++n}`, ...payload }; t[table].push(r); return { data: r, error: null }; },
        maybeSingle: async () => ({ data: null, error: null }),
        then: (res: any) => res({ data: null, error: null }),
      };
      return b;
    };
    void client;
    const p = createProcessInbound({
      client: { from, rpc: async () => ({ data: 'conversations-x', error: null }) } as any,
      resolve: async () => ({ ...conn }),
      enqueueReply: enqueue as any,
      optOut: optOut as any,
      recordContact: async () => ({ status: 'ok' as const, isNew: true, activeCount: 1, maxContacts: 100, usageWarning: false }),
    });
    await p('cloud_api', [{ providerMessageId: 'w1', externalUserId: '2010', kind: 'text', text: 'STOP', receivedAt: NOW, channelExternalId: 'x' }]);
    expect(optOut).toHaveBeenCalledTimes(1);
    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe('outbox migrations', () => {
  const dir = join(process.cwd(), 'supabase/migrations');
  const cronFile = readdirSync(dir).filter((f) => /outbox.*cron|cron.*outbox/i.test(f))[0];
  const sql = cronFile ? readFileSync(join(dir, cronFile), 'utf8') : '';

  it('cron migration exists, is idempotent and every-minute', () => {
    expect(cronFile).toBeTruthy();
    expect(sql).toMatch(/CREATE EXTENSION IF NOT EXISTS pg_cron/i);
    expect(sql).toMatch(/CREATE EXTENSION IF NOT EXISTS pg_net/i);
    expect(sql).toMatch(/cron\.unschedule/i);
    expect(sql).toMatch(/cron\.schedule\(\s*'outbox-drain'\s*,\s*'\* \* \* \* \*'/i);
    expect(sql).toMatch(/net\.http_post/i);
  });

  it('reads secret and url from Vault, with no literal secret or URL', () => {
    expect(sql).toMatch(/vault\.decrypted_secrets/);
    expect(sql).toMatch(/name = 'cron_secret'/);
    expect(sql).toMatch(/name = 'app_url'/);
    expect(sql).not.toMatch(/https?:\/\//i);
    expect(sql).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/);
    expect(sql).not.toMatch(/Bearer\s+[A-Za-z0-9]{12,}/);
  });

  it('does not recreate T07 objects', () => {
    expect(sql).not.toMatch(/CREATE TABLE[^;]*outbox/i);
    expect(sql).not.toMatch(/claim_outbox_batch|enqueue_reply/i);
  });
});

describe('providers only called from drain.ts', () => {
  it('no other src file calls provider send', () => {
    const hits: string[] = [];
    (function walk(d: string) {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !p.includes(join('src', 'lib', 'channels')) && !p.endsWith(join('outbox', 'drain.ts'))
          && /(Provider|provider|conn)\w*\.send\(|\.send\(\s*conn/.test(readFileSync(p, 'utf8'))) hits.push(p);
      }
    })('src');
    expect(hits).toEqual([]);
  });
});

beforeEach(() => {});

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRecordActiveContact } from '@/lib/saas/contacts';
import { createProcessInbound } from '@/lib/inbound/processInbound';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261226_active_contacts_atomic.sql'), 'utf8');

describe('migration 20261226_active_contacts_atomic.sql (SQL text)', () => {
  it('is a hardened, idempotent SECURITY DEFINER function', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.record_active_contact/);
    expect(sql).toMatch(/SECURITY DEFINER/);
    expect(sql).toMatch(/SET search_path = public/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.record_active_contact\(UUID, UUID\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.record_active_contact\(UUID, UUID\) TO service_role/);
    expect(sql).not.toMatch(/TO (anon|authenticated|PUBLIC)\s*;/);
  });
  it('upserts atomically on the real unique key and locks the subscription row', () => {
    expect(sql).toMatch(/ON CONFLICT \(tenant_id, customer_id, billing_cycle_month\)/);
    expect(sql).toMatch(/FOR UPDATE/);
  });
  it('only uses columns that exist in the earlier migrations', () => {
    const base = readFileSync(join(process.cwd(), 'supabase/migrations/20261123_saas_foundation.sql'), 'utf8');
    for (const c of ['billing_cycle_month', 'message_count', 'last_interaction_at']) {
      expect(base).toContain(c);
      expect(sql).toContain(c);
    }
    expect(sql).toContain('max_active_contacts');
    expect(sql).toMatch(/audit_logs \(actor_role, action, resource_type, resource_id, metadata\)/);
  });
  it('audit row for the 80% warning is deduplicated per month and holds no PII', () => {
    expect(sql).toMatch(/IF NOT EXISTS[\s\S]*active_contacts\.usage_80[\s\S]*metadata->>'period' = v_period/);
    expect(sql).not.toMatch(/phone|platform_id|name/i);
  });
});

/** Fake rpc implementing the same semantics as the SQL function; the lock is modelled by a per-tenant promise chain. */
function fakeDb(maxContacts: number | null) {
  const meter = new Map<string, number>(); // `${tenant}:${customer}` -> message_count (period fixed)
  const audits: Array<Record<string, unknown>> = [];
  let chain: Promise<unknown> = Promise.resolve();
  const body = (t: string, c: string) => {
    if (maxContacts === null) return [{ status: 'no_subscription', is_new: false, active_count: 0, max_contacts: 0, usage_warning: false }];
    const count = [...meter.keys()].filter((k) => k.startsWith(`${t}:`)).length;
    const key = `${t}:${c}`;
    if (meter.has(key)) {
      meter.set(key, meter.get(key)! + 1);
      return [{ status: 'ok', is_new: false, active_count: count, max_contacts: maxContacts, usage_warning: count * 5 >= maxContacts * 4 }];
    }
    if (count >= maxContacts) return [{ status: 'limit_reached', is_new: false, active_count: count, max_contacts: maxContacts, usage_warning: true }];
    meter.set(key, 1);
    const n = count + 1;
    const warn = n * 5 >= maxContacts * 4;
    if (warn && !audits.some((a) => a.action === 'active_contacts.usage_80')) audits.push({ action: 'active_contacts.usage_80', metadata: { active_count: n } });
    return [{ status: 'ok', is_new: true, active_count: n, max_contacts: maxContacts, usage_warning: warn }];
  };
  const rpc = (fn: string, a: { p_tenant_id: string; p_customer_id: string }) => {
    expect(fn).toBe('record_active_contact');
    const run = chain.then(async () => { await Promise.resolve(); return { data: body(a.p_tenant_id, a.p_customer_id), error: null }; });
    chain = run;
    return run;
  };
  return { client: { rpc }, meter, audits };
}

describe('record active contact (atomic semantics)', () => {
  it('50 concurrent messages from the same customer = exactly 1 active contact', async () => {
    const db = fakeDb(100);
    const rec = createRecordActiveContact(db.client);
    const res = await Promise.all(Array.from({ length: 50 }, () => rec('T', 'C1')));
    expect(db.meter.size).toBe(1);
    expect(res.filter((r) => r.isNew)).toHaveLength(1);
    expect(res.every((r) => r.status === 'ok')).toBe(true);
    expect(db.meter.get('T:C1')).toBe(50);
  });

  it('blocks NEW contacts over the limit but existing ones keep working', async () => {
    const db = fakeDb(2);
    const rec = createRecordActiveContact(db.client);
    expect((await rec('T', 'A')).status).toBe('ok');
    expect((await rec('T', 'B')).status).toBe('ok');
    const blocked = await rec('T', 'C');
    expect(blocked).toMatchObject({ status: 'limit_reached', isNew: false, activeCount: 2, maxContacts: 2 });
    expect((await rec('T', 'A')).status).toBe('ok');
    expect(db.meter.size).toBe(2);
  });

  it('concurrent new contacts never exceed the limit', async () => {
    const db = fakeDb(5);
    const rec = createRecordActiveContact(db.client);
    const res = await Promise.all(Array.from({ length: 20 }, (_, i) => rec('T', `C${i}`)));
    expect(db.meter.size).toBe(5);
    expect(res.filter((r) => r.status === 'limit_reached')).toHaveLength(15);
  });

  it('warns at 80% and writes the audit row once, without PII', async () => {
    const db = fakeDb(10);
    const rec = createRecordActiveContact(db.client);
    const out = [];
    for (let i = 0; i < 10; i++) out.push(await rec('T', `C${i}`));
    expect(out.slice(0, 7).every((r) => !r.usageWarning)).toBe(true);
    expect(out.slice(7).every((r) => r.usageWarning)).toBe(true);
    expect(db.audits).toHaveLength(1);
    expect(JSON.stringify(db.audits)).not.toMatch(/phone|\+?20\d{9}/);
  });

  it('no subscription -> no_subscription; rpc error throws (no in-memory fallback)', async () => {
    const rec = createRecordActiveContact(fakeDb(null).client);
    expect((await rec('T', 'A')).status).toBe('no_subscription');
    const bad = createRecordActiveContact({ rpc: async () => ({ data: null, error: { message: 'down' } }) });
    await expect(bad('T', 'A')).rejects.toThrow(/record_active_contact failed/);
  });
});

describe('processInbound wiring', () => {
  it('over-limit new contact is dropped with an audit row and never answered', async () => {
    const audits: Array<Record<string, unknown>> = [];
    let n = 0;
    const from = (table: string) => {
      const b: Record<string, unknown> = {};
      const row = () => ({ id: `${table}-${++n}` });
      Object.assign(b, {
        upsert: () => b, select: () => b, insert: (p: Record<string, unknown>) => { if (table === 'audit_logs') audits.push(p); return b; },
        single: async () => ({ data: row(), error: null }),
        then: (r: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(r),
      });
      return b;
    };
    const enqueue = async () => { throw new Error('must not enqueue'); };
    const p = createProcessInbound({
      client: { from },
      resolve: async () => ({ id: 'c', tenantId: 'T', provider: 'cloud_api', externalId: 'x', credentials: {}, status: 'active' }),
      enqueueReply: enqueue,
      recordContact: async () => ({ status: 'limit_reached', isNew: false, activeCount: 2, maxContacts: 2, usageWarning: true }),
    });
    const r = await p('cloud_api', [{ providerMessageId: 'w1', externalUserId: '2010', kind: 'text', text: 'hi', receivedAt: new Date(), channelExternalId: 'x' }]);
    expect(r).toEqual({ accepted: 0, duplicates: 0, dropped: 1 });
    expect(audits[0]).toMatchObject({ action: 'inbound.dropped', metadata: { reason: 'contact_limit_reached' } });
    expect(JSON.stringify(audits)).not.toContain('hi"');
  });
});

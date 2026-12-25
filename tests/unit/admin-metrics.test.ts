import { describe, it, expect, vi } from 'vitest';
import { aggregateMetrics, createAdminMetricsHandlers, type MetricsInput } from '@/lib/admin/metricsApi';

const now = new Date('2026-12-25T12:00:00Z');
const fixture: MetricsInput = {
  messages: [
    { created_at: '2026-12-25T10:00:00Z', sender_type: 'customer', tenant_id: 't1' },
    { created_at: '2026-12-25T11:00:00Z', sender_type: 'customer', tenant_id: 't2' },
    { created_at: '2026-12-24T09:00:00Z', sender_type: 'customer', tenant_id: 't1' },
    { created_at: '2026-12-24T09:30:00Z', sender_type: 'agent', tenant_id: 't3' },
    { created_at: '2026-12-10T09:00:00Z', sender_type: 'customer', tenant_id: 't4' },
  ],
  outbox: [
    { status: 'sent', updated_at: '2026-12-25T10:00:00Z' },
    { status: 'sent', updated_at: '2026-12-24T10:00:00Z' },
    { status: 'sent', updated_at: '2026-12-23T10:00:00Z' },
    { status: 'dead', updated_at: '2026-12-23T11:00:00Z' },
    { status: 'dead', updated_at: '2026-12-01T11:00:00Z' },
    { status: 'pending', updated_at: '2026-12-25T11:00:00Z' },
  ],
  ledger: [
    { amount: -1, created_at: '2026-12-25T10:00:00Z' },
    { amount: -2, created_at: '2026-12-24T10:00:00Z' },
    { amount: 500, created_at: '2026-12-24T10:00:00Z' },
    { amount: -9, created_at: '2026-12-01T10:00:00Z' },
  ],
  orders: [{ created_at: '2026-12-25T10:00:00Z' }, { created_at: '2026-12-02T10:00:00Z' }],
  errors: [
    { kind: 'a', created_at: '2026-12-25T10:00:00Z' },
    { kind: 'b', created_at: '2026-12-24T10:00:00Z' },
    { kind: 'a', created_at: '2026-12-23T10:00:00Z' },
    { kind: 'a', created_at: '2026-11-23T10:00:00Z' },
  ],
};

describe('aggregateMetrics', () => {
  it('matches hand-computed numbers', () => {
    const m = aggregateMetrics(fixture, now);
    expect(m.activeTenants).toBe(2);
    expect(m.messagesTotal).toBe(3);
    expect(m.messagesPerDay).toHaveLength(7);
    expect(m.messagesPerDay.at(-1)).toEqual({ day: '2026-12-25', count: 2 });
    expect(m.messagesPerDay.at(-2)).toEqual({ day: '2026-12-24', count: 1 });
    expect(m.replySent).toBe(3);
    expect(m.replyDead).toBe(1);
    expect(m.replySuccessRate).toBe(0.75);
    expect(m.creditsConsumed).toBe(3);
    expect(m.orders).toBe(1);
    expect(m.incidentsTotal).toBe(3);
    expect(m.incidentsByKind).toEqual([{ kind: 'a', count: 2 }, { kind: 'b', count: 1 }]);
  });
  it('empty data gives zeros, not NaN', () => {
    const m = aggregateMetrics({ messages: [], outbox: [], ledger: [], orders: [], errors: [] }, now);
    expect(m.replySuccessRate).toBe(0);
    expect(m.activeTenants).toBe(0);
    expect(m.creditsConsumed).toBe(0);
    expect(m.messagesPerDay.every((d) => d.count === 0)).toBe(true);
    expect(JSON.stringify(m)).not.toContain('null');
  });
});

describe('GET handler gate', () => {
  const load = vi.fn(async () => fixture);
  const mk = (user: { userId: string; email: string } | null, owner: boolean) =>
    createAdminMetricsHandlers({ getUser: async () => user, isOwner: () => owner, load, now: () => now });
  it('401 logged out, no data read', async () => {
    const r = await mk(null, false).GET();
    expect(r.status).toBe(401);
    expect(load).not.toHaveBeenCalled();
  });
  it('403 non-owner, no data read', async () => {
    const r = await mk({ userId: 'u', email: 'x@y.z' }, false).GET();
    expect(r.status).toBe(403);
    expect(load).not.toHaveBeenCalled();
  });
  it('200 owner with aggregates', async () => {
    const r = await mk({ userId: 'u', email: 'o@y.z' }, true).GET();
    expect(r.status).toBe(200);
    expect((await r.json()).metrics.creditsConsumed).toBe(3);
  });
  it('500 when load fails', async () => {
    const h = createAdminMetricsHandlers({ getUser: async () => ({ userId: 'u', email: 'o@y.z' }), isOwner: () => true, load: async () => { throw new Error('x'); } });
    expect((await h.GET()).status).toBe(500);
  });
});

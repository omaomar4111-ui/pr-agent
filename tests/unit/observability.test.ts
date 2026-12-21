import { describe, it, expect } from 'vitest';
import { createLogger, memoryStore, buildErrorReport } from '@/lib/observability/logger';

describe('observability logger', () => {
  it('a deliberate error appears in the 24h report, counted per kind', async () => {
    const store = memoryStore();
    const log = createLogger(store);
    await log.logError('webhook', new Error('boom'), { route: '/api/webhooks/x' });
    await log.logError('webhook', new Error('boom2'));
    await log.logError('outbox', 'plain string');
    const report = await buildErrorReport(store, new Date());
    expect(report.total).toBe(3);
    expect(report.byKind).toEqual({ webhook: 2, outbox: 1 });
  });

  it('ignores errors older than 24h', async () => {
    const store = memoryStore();
    const old = new Date(Date.now() - 25 * 3600_000).toISOString();
    await store.insert({ kind: 'old', route: null, message: 'x', tenant_id: null, meta: {}, created_at: old });
    const report = await buildErrorReport(store, new Date());
    expect(report.total).toBe(0);
  });

  it('truncates message and keeps only primitive meta', async () => {
    const store = memoryStore();
    const log = createLogger(store);
    await log.logError('k', new Error('a'.repeat(5000)), { meta: { n: 1, s: 'x', o: { deep: 1 } as never } });
    const [row] = store.rows;
    expect(row.message.length).toBeLessThanOrEqual(500);
    expect(row.meta).toEqual({ n: 1, s: 'x' });
  });

  it('never throws when the store fails', async () => {
    const log = createLogger({ insert: async () => { throw new Error('db down'); }, listSince: async () => [] });
    await expect(log.logError('k', new Error('x'))).resolves.toBeUndefined();
  });
});

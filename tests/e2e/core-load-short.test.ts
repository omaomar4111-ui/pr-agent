import { describe, it, expect } from 'vitest';
import { runCoreLoad, SHORT } from '../load-swarm';

describe('core loop load (short CI mode)', () => {
  it('10 tenants x 1 msg/s with redeliveries: no duplicates, nothing lost, p95 < 8s', async () => {
    const r = await runCoreLoad(SHORT);
    expect(r.uniqueInbound).toBe(r.tenants * SHORT.simSeconds);
    expect(r.duplicateDeliveries).toBeGreaterThan(0);
    expect(r.sent).toBe(r.uniqueInbound);
    expect(r.duplicateSends).toBe(0);
    expect(r.lost).toBe(0);
    expect(r.llmCalls).toBe(r.uniqueInbound);
    expect(r.creditsHeld).toBe(0);
    expect(r.p95Ms).toBeLessThan(8000);
  }, 20000);
});

import { expect, it, vi } from 'vitest';
import { sweepOutbox } from '@/lib/outbox/sweep';

const order = vi.hoisted(() => [] as string[]);
const drain = vi.hoisted(() => vi.fn(async () => { order.push('drain'); return {}; }));
vi.mock('@/lib/inbound/sweepUnanswered', () => ({ sweepUnanswered: async () => { await Promise.resolve(); order.push('unanswered'); } }));
vi.mock('next/server', () => ({ after: (f: () => unknown) => f() }));
vi.mock('@/lib/outbox/drain', () => ({ drainOutbox: drain }));

it('retries due replies at most once per interval, answering forgotten messages first', async () => {
  const t = 1_000_000;
  expect([sweepOutbox(t), sweepOutbox(t + 5_000), sweepOutbox(t + 25_000)]).toEqual([true, false, true]);
  await vi.waitFor(() => expect(drain).toHaveBeenCalledTimes(2));
  expect(order.indexOf('unanswered')).toBeLessThan(order.indexOf('drain'));
});

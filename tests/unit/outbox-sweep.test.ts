import { expect, it, vi } from 'vitest';
import { sweepOutbox } from '@/lib/outbox/sweep';

const drain = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('next/server', () => ({ after: (f: () => unknown) => f() }));
vi.mock('@/lib/outbox/drain', () => ({ drainOutbox: drain }));

it('retries due replies at most once per interval', () => {
  const t = 1_000_000;
  expect([sweepOutbox(t), sweepOutbox(t + 5_000), sweepOutbox(t + 25_000)]).toEqual([true, false, true]);
  expect(drain).toHaveBeenCalledTimes(2);
});

import { after } from 'next/server';
import { drainOutbox } from '@/lib/outbox/drain';
import { sweepUnanswered } from '@/lib/inbound/sweepUnanswered';

const EVERY_MS = 20_000;
let last = 0;

/**
 * Answers forgotten messages, then sends replies that are due for another try. Called from the pages' own polling, so a failed reply is
 * retried while someone is waiting for it, without a paid scheduler. At most once per interval per instance.
 */
export function sweepOutbox(now = Date.now()): boolean {
  if (now - last < EVERY_MS) return false;
  last = now;
  after(async () => {
    await sweepUnanswered();
    try { await drainOutbox({ limit: 10 }); } catch { console.error('outbox sweep failed'); }
  });
  return true;
}

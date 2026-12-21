import { it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { runCoreLoad, FULL } from '../load-swarm';

it('core loop full load run', async () => {
  const r = await runCoreLoad(FULL);
  console.log(JSON.stringify(r, null, 2));
  if (process.env.LOAD_WRITE_RESULT) writeFileSync(process.env.LOAD_WRITE_RESULT, JSON.stringify(r, null, 2));
  expect(r.sent).toBe(r.uniqueInbound);
  expect(r.duplicateSends).toBe(0);
  expect(r.lost).toBe(0);
  expect(r.p95Ms).toBeLessThan(8000);
}, 60000);

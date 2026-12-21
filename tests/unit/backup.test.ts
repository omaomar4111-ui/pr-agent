import { describe, it, expect } from 'vitest';
// @ts-expect-error plain .mjs module without types
import * as B from '../../scripts/lib/backup.mjs';

type Row = Record<string, unknown>;
function fakeClient(init: Record<string, Row[]> = {}) {
  const db: Record<string, Row[]> = {};
  for (const t of B.TABLES) db[t] = [...(init[t] ?? [])];
  return {
    db,
    from(t: string) {
      return {
        select(_c: string, opts?: { count?: string; head?: boolean }) {
          if (opts?.head) return Promise.resolve({ count: db[t].length, error: null });
          let rows = db[t];
          return {
            order() { rows = [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id))); return this; },
            range(a: number, b: number) { return Promise.resolve({ data: rows.slice(a, b + 1), error: null }); },
          };
        },
        insert(rows: Row[]) { db[t].push(...rows); return Promise.resolve({ error: null }); },
      };
    },
  };
}

const KEY = '0123456789abcdef0123456789abcdef';
const mk = (n: number, extra: Row = {}) => Array.from({ length: n }, (_, i) => ({ id: String(i).padStart(5, '0'), v: i, ...extra }));
const seed = () => ({
  tenants: mk(3), customers: mk(7), conversations: mk(2), messages: mk(2500), orders: mk(4),
  payments: mk(1), credit_ledger: mk(5),
  channel_connections: [
    { id: 'a', credentials: { token: 'PLAINTEXT-SECRET-123' } },
    { id: 'b', credentials_enc: 'PLAINTEXT-SECRET-456' },
  ],
});

async function run(src: ReturnType<typeof fakeClient>, pageSize?: number) {
  const files: Record<string, string> = {};
  const counts = await B.exportTables(src, { key: B.parseKey(KEY), pageSize, write: (t: string, s: string) => { files[t] = (files[t] ?? '') + s; } });
  return { files, counts };
}

describe('backup', () => {
  it('export -> import into empty fake DB gives identical counts', async () => {
    const src = fakeClient(seed());
    const { files, counts } = await run(src);
    const dst = fakeClient();
    const imported = await B.importTables(dst, { read: async (t: string) => files[t] ?? '' });
    const cmp = B.compareCounts(counts, await B.countRows(dst));
    expect(cmp.ok).toBe(true);
    expect(imported).toEqual(counts);
    expect(counts.messages).toBe(2500);
  });
  it('no plaintext credentials in output; app-encrypted values kept as stored', async () => {
    const s = seed();
    const stored = Buffer.alloc(40, 7).toString('base64');
    s.channel_connections.push({ id: 'c', credentials_enc: stored });
    const { files } = await run(fakeClient(s));
    const all = Object.values(files).join('\n');
    expect(all).not.toContain('PLAINTEXT-SECRET');
    expect(files.channel_connections).toContain(B.BK_PREFIX);
    expect(files.channel_connections).toContain(stored);
  });
  it('pages across more than one page', async () => {
    const src = fakeClient({ messages: mk(25) });
    let calls = 0;
    const orig = src.from.bind(src);
    src.from = (t: string) => { if (t === 'messages') calls++; return orig(t); };
    const { counts } = await run(src, 10);
    expect(counts.messages).toBe(25);
    expect(calls).toBe(3);
  });
});

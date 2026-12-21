// Pure, testable backup logic. No env reads, no network of its own: a Supabase-like client is injected.
import { createCipheriv, randomBytes } from 'node:crypto';

export const TABLES = [
  'tenants', 'customers', 'conversations', 'messages',
  'orders', 'payments', 'credit_ledger', 'channel_connections',
];
export const PAGE_SIZE = 1000;
const CRED_COLUMNS = ['credentials_enc', 'credentials'];
export const BK_PREFIX = 'bk1:';

export function parseKey(raw) {
  if (!raw) throw new Error('backup key is not set');
  const key = [Buffer.from(raw, 'base64'), Buffer.from(raw, 'hex'), Buffer.from(raw, 'utf8')].find((b) => b.length === 32);
  if (!key) throw new Error('backup key must be 32 bytes (base64, hex or raw)');
  return key;
}

/** AES-256-GCM, same layout as src/lib/crypto.ts: base64(iv | tag | ciphertext). */
export function encryptWith(key, plain) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}

// App-encrypted values are base64(12 iv + 16 tag + data): at least 28 bytes decoded, base64 charset only.
export function looksEncrypted(v) {
  return typeof v === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(v) && Buffer.from(v, 'base64').length >= 29;
}

/**
 * Credentials never leave in plaintext. Values already in the app's encrypted form are kept as stored;
 * anything else (plain string, object) is encrypted with the backup key and tagged with BK_PREFIX.
 */
export function protectRow(table, row, key) {
  if (table !== 'channel_connections') return row;
  const out = { ...row };
  for (const col of CRED_COLUMNS) {
    const v = out[col];
    if (v === undefined || v === null) continue;
    if (looksEncrypted(v)) continue;
    out[col] = BK_PREFIX + encryptWith(key, typeof v === 'string' ? v : JSON.stringify(v));
  }
  return out;
}

export function toJsonl(rows) {
  return rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
}

export function parseJsonl(text) {
  return text.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

/** Async generator of pages, ordered by id so paging is stable. */
export async function* readPages(client, table, pageSize = PAGE_SIZE) {
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client.from(table).select('*').order('id', { ascending: true }).range(from, from + pageSize - 1);
    if (error) throw new Error(`read ${table} failed: ${error.message}`);
    if (!data || data.length === 0) return;
    yield data;
    if (data.length < pageSize) return;
  }
}

/** Returns {table: {count, jsonl}} using the injected writer(table, text) per page append. */
export async function exportTables(client, { key, write, tables = TABLES, pageSize = PAGE_SIZE }) {
  const counts = {};
  for (const t of tables) {
    let n = 0;
    for await (const page of readPages(client, t, pageSize)) {
      await write(t, toJsonl(page.map((r) => protectRow(t, r, key))));
      n += page.length;
    }
    counts[t] = n;
  }
  return counts;
}

export async function importTables(client, { read, tables = TABLES, batch = 500 }) {
  const counts = {};
  for (const t of tables) {
    const rows = parseJsonl((await read(t)) ?? '');
    for (let i = 0; i < rows.length; i += batch) {
      const { error } = await client.from(t).insert(rows.slice(i, i + batch));
      if (error) throw new Error(`insert ${t} failed: ${error.message}`);
    }
    counts[t] = rows.length;
  }
  return counts;
}

export async function countRows(client, tables = TABLES) {
  const out = {};
  for (const t of tables) {
    const { count, error } = await client.from(t).select('*', { count: 'exact', head: true });
    if (error) throw new Error(`count ${t} failed: ${error.message}`);
    out[t] = count ?? 0;
  }
  return out;
}

export function compareCounts(expected, actual) {
  const rows = Object.keys(expected).map((t) => ({ table: t, expected: expected[t], actual: actual[t] ?? 0, ok: expected[t] === (actual[t] ?? 0) }));
  return { ok: rows.every((r) => r.ok), rows };
}

export function formatCounts(rows) {
  return rows.map((r) => `${r.ok ? 'OK ' : 'BAD'} ${r.table}: expected ${r.expected}, actual ${r.actual}`).join('\n');
}

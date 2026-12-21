// Restore into an EMPTY database: node scripts/import-backup.mjs <dir>. Credentials stay in stored (encrypted) form.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { importTables, countRows, compareCounts, formatCounts, TABLES } from './lib/backup.mjs';

const dir = process.argv[2];
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!dir || !url || !svc) { console.error('Usage: import-backup.mjs <dir> (needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)'); process.exit(1); }
const client = createClient(url, svc, { auth: { persistSession: false } });
const before = await countRows(client);
if (Object.values(before).some((n) => n > 0)) { console.error('Target database is not empty; aborting.'); process.exit(1); }
const read = (t) => (existsSync(join(dir, `${t}.jsonl`)) ? readFileSync(join(dir, `${t}.jsonl`), 'utf8') : '');
const expected = await importTables(client, { read, tables: TABLES });
const res = compareCounts(expected, await countRows(client));
console.log(formatCounts(res.rows));
process.exit(res.ok ? 0 : 1);

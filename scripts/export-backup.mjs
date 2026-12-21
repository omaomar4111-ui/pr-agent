// Weekly backup: node scripts/export-backup.mjs [outDir]. Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BACKUP_KEY (or CHANNEL_SECRET_KEY).
import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { exportTables, parseKey, TABLES } from './lib/backup.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !svc) { console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const key = parseKey(process.env.BACKUP_KEY || process.env.CHANNEL_SECRET_KEY);
const dir = process.argv[2] || join('backups', new Date().toISOString().slice(0, 10));
mkdirSync(dir, { recursive: true });
for (const t of TABLES) writeFileSync(join(dir, `${t}.jsonl`), '');
const client = createClient(url, svc, { auth: { persistSession: false } });
const counts = await exportTables(client, { key, write: (t, text) => appendFileSync(join(dir, `${t}.jsonl`), text) });
writeFileSync(join(dir, 'counts.json'), JSON.stringify(counts, null, 2));
console.log(`Exported to ${dir}`);
for (const [t, n] of Object.entries(counts)) console.log(`${t}: ${n}`);

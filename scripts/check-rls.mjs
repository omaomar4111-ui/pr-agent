#!/usr/bin/env node
// Exits 1 if any table created in supabase/migrations/*.sql (schema public) never gets
// ALTER TABLE ... ENABLE ROW LEVEL SECURITY. Static text check, no database needed.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = String.raw`((?:"?[A-Za-z_][\w$]*"?\.)?"?[A-Za-z_][\w$]*"?)`;

function parseName(raw) {
  const parts = raw.replace(/"/g, '').toLowerCase().split('.');
  return parts.length === 2 ? { schema: parts[0], table: parts[1] } : { schema: 'public', table: parts[0] };
}

export function stripComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

/** @param {{name:string, sql:string}[]} files in migration order */
export function findTablesWithoutRls(files) {
  const created = new Set();
  const enabled = new Set();
  for (const { sql } of files) {
    const text = stripComments(sql);
    for (const m of text.matchAll(new RegExp(String.raw`\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${NAME}`, 'gi'))) {
      const { schema, table } = parseName(m[1]);
      if (schema === 'public') created.add(table);
    }
    for (const m of text.matchAll(new RegExp(String.raw`\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?${NAME}`, 'gi'))) {
      const { schema, table } = parseName(m[1]);
      if (schema === 'public') { created.delete(table); enabled.delete(table); }
    }
    for (const m of text.matchAll(new RegExp(String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${NAME}\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY`, 'gi'))) {
      const { schema, table } = parseName(m[1]);
      if (schema === 'public') enabled.add(table);
    }
  }
  return [...created].filter((t) => !enabled.has(t)).sort();
}

export function loadMigrations(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    .map((name) => ({ name, sql: readFileSync(join(dir, name), 'utf8') }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? 'supabase/migrations';
  const files = loadMigrations(dir);
  const missing = findTablesWithoutRls(files);
  if (missing.length) {
    console.error('Tables in public without ENABLE ROW LEVEL SECURITY:', missing.join(', '));
    process.exit(1);
  }
  console.log(`OK: every public table in ${files.length} migrations has RLS enabled`);
}

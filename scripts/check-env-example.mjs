#!/usr/bin/env node
// Exits 1 if any process.env.NAME used under src/ is missing from .env.example.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const BUILTIN = new Set(['NODE_ENV']);
const used = new Set();
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(e.name))
      for (const m of readFileSync(p, 'utf8').matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) used.add(m[1]);
  }
})('src');
const declared = new Set(readFileSync('.env.example', 'utf8').split('\n')
  .map((l) => /^([A-Z][A-Z0-9_]*)=/.exec(l)?.[1]).filter(Boolean));
const missing = [...used].filter((n) => !BUILTIN.has(n) && !declared.has(n)).sort();
if (missing.length) { console.error('Missing from .env.example:', missing.join(', ')); process.exit(1); }
console.log(`OK: ${used.size} env names checked`);

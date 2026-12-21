#!/usr/bin/env node
// Exits 1 if a known mock pattern reappears in src/app/api. Static text check, no build needed.
// Patterns come from the mocks removed in M2-T04. The public demo chat route (api/chat) is exempt
// from the demo-tenant rule only; it still may not contain fake data arrays.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PATTERNS = [
  { id: 'demo-tenant-fallback', re: /demo-tenant-id|default-tenant|demo-store|MOCK_PHONE_ID/ },
  { id: 'mock-named-data', re: /\b(?:const|let|var)\s+(?:mock[A-Z_]\w*|MOCK_\w+|memoryCatalog|fallbackMembers|VISITOR_TELEMETRY_LOGS|PENDING_LEADS|PROACTIVE_TRIGGERS)\b/ },
  { id: 'mock-comment-or-flag', re: /Default mock|Mock event|Mock simulation|connect_mock|Local Mode\)|\(simulation mode\)|sha256=test_signature_mock/ },
  { id: 'random-generated-data', re: /Math\.random\s*\(/ },
  { id: 'fake-id-from-clock', re: /`(?:TENANT|CAMP|prod|cr|tm)-\$\{Date\.now\(\)/ },
  { id: 'hardcoded-demo-key', re: /pr_live_demo|pra_live_/ },
];

/** @param {{name:string, text:string}[]} files */
export function findMocks(files) {
  const hits = [];
  for (const { name, text } of files) {
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      for (const p of PATTERNS) {
        if (p.re.test(line)) hits.push(`${name}:${i + 1} [${p.id}] ${line.trim().slice(0, 100)}`);
      }
    });
  }
  return hits;
}

export function loadSources(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      const full = join(d, e);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|mjs)$/.test(e)) out.push({ name: relative(process.cwd(), full), text: readFileSync(full, 'utf8') });
    }
  };
  walk(dir);
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? 'src/app/api';
  const files = loadSources(dir);
  const hits = findMocks(files);
  if (hits.length) {
    console.error('Mock patterns found in ' + dir + ':\n' + hits.join('\n'));
    process.exit(1);
  }
  console.log(`OK: no mock patterns in ${files.length} files under ${dir}`);
}

#!/usr/bin/env node
// Secrets scanner (no deps). Usage: node scripts/scan-secrets.mjs --out <file>
// Stdout: counts and locations only. Masked details go to --out.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';

const outIdx = process.argv.indexOf('--out');
const outFile = outIdx > -1 ? process.argv[outIdx + 1] : null;

const RULES = [
  ['google_api_key', /AIza[0-9A-Za-z_\-]{35}/g],
  ['jwt', /eyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g],
  ['github_token', /(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g],
  ['sk_key', /sk-(?:ant-)?[A-Za-z0-9_-]{20,}/g],
  ['meta_token', /EAA[A-Za-z0-9]{50,}/g],
  ['private_key_block', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g],
  ['url_password', /[a-z][a-z0-9+.-]*:\/\/[^\s:\/@'"]+:[^\s@\/'"]{3,}@[^\s'"]+/gi],
];
const SKIP_DIR = new Set(['node_modules', '.next', '.git']);
const SKIP_FILE = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|\.(png|jpe?g|gif|webp|ico|svg|zip|gz|pdf|woff2?|ttf|mp4|mov)$)/i;

const mask = (v) => `${v.slice(0, 4)}...${v.length}`;
const findings = [];

function scanLine(line, file, lineNo, commit, present) {
  for (const [type, re] of RULES) {
    re.lastIndex = 0;
    for (const m of line.matchAll(re)) {
      let t = type;
      if (type === 'jwt') {
        try {
          const p = JSON.parse(Buffer.from(m[0].split('.')[1], 'base64url').toString());
          if (p.role === 'service_role') t = 'jwt_service_role';
        } catch { /* not decodable */ }
      }
      if (type === 'url_password' && /(\$\{|<|example|password|user:pass|localhost)/i.test(m[0])) continue;
      findings.push({ type: t, file, line: lineNo, commit, present, masked: mask(m[0]) });
    }
  }
}

function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIR.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (!SKIP_FILE.test(e.name) && statSync(p).size < 2_000_000) {
      const txt = readFileSync(p, 'utf8');
      if (txt.includes('\0')) continue;
      txt.split('\n').forEach((l, i) => scanLine(l, p.replace(/^\.\//, ''), i + 1, 'WORKTREE', true));
    }
  }
}
walk('.');

// History: added lines of each commit
const git = (args) => execFileSync('git', args, { maxBuffer: 1 << 30, encoding: 'utf8' });
const tracked = new Set(git(['ls-files']).split('\n'));
const log = git(['log', '--all', '--no-merges', '-p', '-U0', '--no-color', '--format=@@C %h']);
let commit = '', file = '', lineNo = 0, skip = false;
const envCommits = new Set();
for (const l of log.split('\n')) {
  if (l.startsWith('@@C ')) { commit = l.slice(4); continue; }
  if (l.startsWith('+++ ')) {
    file = l.slice(6); skip = SKIP_FILE.test(file) || file.split('/').some((s) => SKIP_DIR.has(s));
    const b = basename(file);
    if (/^\.env/.test(b) && b !== '.env.example' && !envCommits.has(commit + file)) {
      envCommits.add(commit + file);
      findings.push({ type: 'committed_env_file', file, line: 0, commit, present: tracked.has(file), masked: '-' });
    }
    continue;
  }
  if (l.startsWith('@@')) { const m = /\+(\d+)/.exec(l); lineNo = m ? +m[1] - 1 : 0; continue; }
  if (l.startsWith('+') && !skip) { lineNo++; scanLine(l.slice(1), file, lineNo, commit, false); }
}
// mark presence in current tree for history findings
for (const f of findings) if (f.commit !== 'WORKTREE' && f.type !== 'committed_env_file') {
  try { f.present = readFileSync(f.file, 'utf8').split('\n')[f.line - 1]?.includes('') && scanPresent(f); } catch { f.present = false; }
}
function scanPresent(f) {
  return findings.some((w) => w.commit === 'WORKTREE' && w.file === f.file && w.masked === f.masked);
}

const counts = {};
for (const f of findings) counts[f.type] = (counts[f.type] || 0) + 1;
console.log('Counts per type:', JSON.stringify(counts));
for (const f of findings) console.log(`${f.type} ${f.file}:${f.line}:${f.commit}${f.present ? ' (in tree)' : ''}`);
if (outFile) {
  writeFileSync(outFile, findings.map((f) =>
    [f.type, f.file, f.line, f.commit, f.present ? 'present' : 'absent', f.masked].join('\t')).join('\n') + '\n');
}
process.exit(0);

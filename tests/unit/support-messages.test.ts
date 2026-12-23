import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SUPPORT_MESSAGES, getSupportMessage, GENERIC_SUPPORT_MESSAGE } from '@/lib/support/messages';

const read = (p: string) => readFileSync(path.resolve(__dirname, '../../', p), 'utf8');
const literals = (s: string) => [...s.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

/** Scan the real source files for error-code unions/constants. */
function scanCodes(): Set<string> {
  const codes = new Set<string>();
  const add = (src: string, re: RegExp) => {
    for (const m of src.matchAll(re)) literals(m[0]).forEach((c) => codes.add(c));
  };
  add(read('src/lib/channels/types.ts'), /errorCode\?:[^;]+;/g);
  add(read('src/lib/ai/generateReply.ts'), /type GenerateReplyStatus =[^;]+;/g);
  add(read('src/lib/creditLedger.ts'), /type CreditError =[^;]+;/g);
  const drain = read('src/lib/outbox/drain.ts');
  add(drain, /DEAD_NOW = new Set\(\[[^\]]+\]\)/g);
  add(drain, /dead\(row, '[a-z_]+'\)/g);
  add(drain, /last_error: '[a-z_]+'/g);
  add(drain, /\?\? '[a-z_]+'/g);
  add(read('src/lib/payments/verifyPayment.ts'), /reason: '[a-z_]+'(\s*\|\s*'[a-z_]+')*/g);
  return codes;
}

describe('support messages', () => {
  const codes = scanCodes();

  it('scan finds the known codes (guards against a broken scan)', () => {
    for (const c of ['window_closed', 'no_credits', 'trial_expired', 'no_connection', 'amount_mismatch', 'insufficient_credits', 'send_failed'])
      expect(codes.has(c), c).toBe(true);
    expect(codes.size).toBeGreaterThan(15);
  });

  it('every code found in source has a message', () => {
    for (const c of codes) expect(SUPPORT_MESSAGES[c], `missing message for ${c}`).toBeDefined();
  });

  it('covers the named merchant states', () => {
    for (const c of ['channel_disconnected', 'low_credits', 'payment_needs_review'])
      expect(SUPPORT_MESSAGES[c], c).toBeDefined();
  });

  it('no message is empty and all are Arabic', () => {
    for (const [code, m] of Object.entries({ ...SUPPORT_MESSAGES, generic: GENERIC_SUPPORT_MESSAGE })) {
      for (const f of [m.title, m.body, m.action]) {
        expect(f.trim().length, code).toBeGreaterThan(0);
        expect(f, code).toMatch(/[\u0600-\u06FF]/);
      }
    }
  });

  it('unknown / empty codes fall back to the generic message', () => {
    expect(getSupportMessage('totally_unknown_xyz')).toBe(GENERIC_SUPPORT_MESSAGE);
    expect(getSupportMessage(undefined)).toBe(GENERIC_SUPPORT_MESSAGE);
    expect(getSupportMessage('')).toBe(GENERIC_SUPPORT_MESSAGE);
    expect(getSupportMessage('__proto__')).toBe(GENERIC_SUPPORT_MESSAGE);
    expect(getSupportMessage('window_closed')).toBe(SUPPORT_MESSAGES.window_closed);
  });
});

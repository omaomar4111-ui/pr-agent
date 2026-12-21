import { describe, it, expect, beforeEach } from 'vitest';
import { randomBytes } from 'node:crypto';
import { encryptSecret, decryptSecret } from '@/lib/crypto';

describe('crypto', () => {
  beforeEach(() => {
    process.env.CHANNEL_SECRET_KEY = randomBytes(32).toString('base64');
  });

  it('round-trips, including Arabic', () => {
    for (const s of ['abc', 'توكن-سري-١٢٣', '']) {
      expect(decryptSecret(encryptSecret(s))).toBe(s);
    }
  });

  it('does not contain plaintext and is non-deterministic', () => {
    const c1 = encryptSecret('my-plain-secret');
    expect(c1).not.toContain('my-plain-secret');
    expect(c1).not.toBe(encryptSecret('my-plain-secret'));
  });

  it('throws on tampered cipher', () => {
    const buf = Buffer.from(encryptSecret('hello'), 'base64');
    buf[buf.length - 1] ^= 1;
    expect(() => decryptSecret(buf.toString('base64'))).toThrow();
  });

  it('throws on garbage / short input', () => {
    expect(() => decryptSecret('abc')).toThrow();
  });

  it('throws when key missing or wrong length', () => {
    delete process.env.CHANNEL_SECRET_KEY;
    expect(() => encryptSecret('x')).toThrow();
    process.env.CHANNEL_SECRET_KEY = 'short';
    expect(() => encryptSecret('x')).toThrow();
  });

  it('fails to decrypt with a different key', () => {
    const c = encryptSecret('hello');
    process.env.CHANNEL_SECRET_KEY = randomBytes(32).toString('base64');
    expect(() => decryptSecret(c)).toThrow();
  });
});

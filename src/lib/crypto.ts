import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { serverSecret } from './serverSecret';

const IV_LEN = 12;
const TAG_LEN = 16;

function getKey(): Buffer {
  const raw = serverSecret('CHANNEL_SECRET_KEY');
  if (!raw) throw new Error('CHANNEL_SECRET_KEY is not set');
  const candidates = [Buffer.from(raw, 'base64'), Buffer.from(raw, 'hex'), Buffer.from(raw, 'utf8')];
  const key = candidates.find((b) => b.length === 32);
  if (!key) throw new Error('CHANNEL_SECRET_KEY must be 32 bytes (base64, hex or raw)');
  return key;
}

/** AES-256-GCM. Output: base64(iv | tag | ciphertext). */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64');
}

export function decryptSecret(cipherText: string): string {
  const buf = Buffer.from(cipherText, 'base64');
  if (buf.length < IV_LEN + TAG_LEN) throw new Error('Invalid cipher');
  const iv = buf.subarray(0, IV_LEN);
  const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const data = buf.subarray(IV_LEN + TAG_LEN);
  const decipher = createDecipheriv('aes-256-gcm', getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

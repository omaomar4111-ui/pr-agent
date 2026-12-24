import { createHmac } from 'node:crypto';

/**
 * A server secret: the env var when set, otherwise 32 bytes derived from the
 * Supabase service role key under its own label. Rotating that key changes the
 * derived value (pending login codes, web visitor cookies, stored channel tokens).
 */
export function serverSecret(name: 'OTP_PEPPER_SECRET' | 'CHANNEL_SECRET_KEY'): string | undefined {
  const explicit = process.env[name];
  if (explicit) return explicit;
  const root = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!root) return undefined;
  return createHmac('sha256', root).update(`pr-agent:${name}:v1`).digest('base64');
}

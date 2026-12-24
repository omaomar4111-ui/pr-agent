import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { serverSecret } from '../serverSecret';

export const VISITOR_COOKIE = 'pr_web_visitor';
export const VISITOR_TTL_SECONDS = 90 * 24 * 60 * 60;

/** Signing key derived from CHANNEL_SECRET_KEY with its own label, so no extra env var is needed. */
function key(): Buffer {
  const raw = serverSecret('CHANNEL_SECRET_KEY');
  if (!raw) throw new Error('CHANNEL_SECRET_KEY is not set');
  return createHmac('sha256', raw).update('web-visitor-cookie-v1').digest();
}

const sign = (scope: string, visitorId: string, exp: number) =>
  createHmac('sha256', key()).update(`${scope}.${visitorId}.${exp}`).digest('base64url');

/** `scope` is the store's connection id: a cookie issued for one store is invalid on another. */
export function createVisitorToken(scope: string, visitorId: string = randomUUID(), now = Date.now()) {
  const exp = Math.floor(now / 1000) + VISITOR_TTL_SECONDS;
  return { visitorId, token: `${visitorId}.${exp}.${sign(scope, visitorId, exp)}` };
}

export function verifyVisitorToken(scope: string, token: string | undefined, now = Date.now()): string | null {
  const [visitorId, expRaw, sig, extra] = (token ?? '').split('.');
  if (!visitorId || !expRaw || !sig || extra !== undefined) return null;
  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp * 1000 <= now) return null;
  const given = Buffer.from(sig);
  const expected = Buffer.from(sign(scope, visitorId, exp));
  return given.length === expected.length && timingSafeEqual(given, expected) ? visitorId : null;
}

export function readCookie(headers: Headers, name: string): string | undefined {
  for (const part of (headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export function visitorCookie(slug: string, token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${VISITOR_COOKIE}=${token}; Path=/api/public/chat/${slug}; Max-Age=${VISITOR_TTL_SECONDS}; HttpOnly; SameSite=Lax${secure}`;
}

import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';

const MAX = { name: 100, contact: 100, message: 2000 } as const;
const MIN_MESSAGE = 10;

function bad(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

/**
 * Public merchant support form. No support table exists, so nothing is stored: only non-sensitive
 * metadata (message length) is logged. Tenant identity is never taken from the body.
 */
export async function POST(req: Request) {
  const limited = await rateLimit(req, { route: 'support.contact', max: 5, windowSeconds: 3600, failMode: 'open' });
  if (limited) return limited;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return bad('البيانات مش مظبوطة، جرب تاني.');
  }
  const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim() : '';
  const contact = typeof o.contact === 'string' ? o.contact.trim() : '';
  const message = typeof o.message === 'string' ? o.message.trim() : '';

  if (!name || name.length > MAX.name) return bad('اكتب اسمك أو اسم المتجر.');
  const isPhone = /^\+?[0-9\s-]{8,20}$/.test(contact);
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
  if (contact.length > MAX.contact || !(isPhone || isEmail)) return bad('اكتب رقم واتساب أو إيميل صحيح للتواصل.');
  if (message.length < MIN_MESSAGE) return bad('اكتب رسالتك بشكل أوضح شوية.');
  if (message.length > MAX.message) return bad('الرسالة طويلة أوي، اختصرها.');

  console.info('[support] message received', { messageLength: message.length, contactType: isEmail ? 'email' : 'phone' });
  return NextResponse.json({ ok: true });
}

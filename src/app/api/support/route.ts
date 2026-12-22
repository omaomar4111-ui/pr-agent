import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { logger } from '@/lib/logger';

const MAX = { name: 100, contact: 100, message: 2000 } as const;
const MIN_MESSAGE = 10;

function bad(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

/**
 * Public merchant support form. The message is stored in `support_messages` (service role) and then
 * forwarded best-effort to Telegram. Tenant identity is never taken from the body (tenant_id stays null).
 */
async function forwardToTelegram(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) logger.error('support.telegram_failed', { status: res.status });
  } catch {
    // Never log the error object: its message can contain the request URL (which holds the token).
    logger.error('support.telegram_failed', { status: 0 });
  }
}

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

  const { error } = await supabaseAdmin.from('support_messages').insert({ name, contact, message });
  if (error) {
    logger.error('support.insert_failed', { code: error.code ?? null });
    return NextResponse.json({ error: 'حصلت مشكلة وإحنا بنسجل رسالتك، جرب تاني بعد شوية.' }, { status: 500 });
  }

  await forwardToTelegram(`رسالة دعم جديدة\nالاسم: ${name}\nللتواصل: ${contact}\n\n${message}`);
  return NextResponse.json({ ok: true });
}

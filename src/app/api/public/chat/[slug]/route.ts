import { parseJson } from '@/lib/apiAuth';
import { after, NextResponse } from 'next/server';
import { rateLimit, type RateLimitOptions } from '@/lib/rateLimit';
import { defaultEnqueueReply, processInboundWith } from '@/lib/inbound/processInbound';
import { drainOutbox } from '@/lib/outbox/drain';
import { sweepOutbox } from '@/lib/outbox/sweep';
import { logError } from '@/lib/observability/logger';
import { resolveWebStore } from '@/lib/web/store';
import { findVisitor, listVisitorMessages } from '@/lib/web/messages';
import { createVisitorToken, readCookie, verifyVisitorToken, visitorCookie, VISITOR_COOKIE } from '@/lib/web/visitor';
import { MAX_MESSAGE_LENGTH } from '@/lib/web/limits';

export const maxDuration = 60;

type Ctx = { params: Promise<{ slug: string }> };

const CLIENT_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const MAX_BODY_CHARS = 8_000;

const json = (body: unknown, status = 200, cookie?: string) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) },
  });
const fail = (status: number, error: string, cookie?: string) => json({ error }, status, cookie);

const NOT_FOUND = 'المتجر ده مش موجود أو المحادثة مقفولة.';
const BAD_REQUEST = 'الرسالة مش مظبوطة، جرب تاني.';
const NOT_SENT = 'رسالتك ما اتبعتتش، جرب تاني بعد شوية.';

export async function GET(req: Request, { params }: Ctx) {
  const limited = await rateLimit(req, { route: 'web.chat.read', max: 300, windowSeconds: 60, failMode: 'open' });
  if (limited) return limited;
  try {
    const { slug } = await params;
    const store = await resolveWebStore(slug);
    if (!store) return fail(404, NOT_FOUND);

    const visitorId = verifyVisitorToken(store.connectionId, readCookie(req.headers, VISITOR_COOKIE));
    if (!visitorId) {
      const issued = createVisitorToken(store.connectionId);
      return json({ store: { name: store.name }, messages: [] }, 200, visitorCookie(slug, issued.token));
    }
    sweepOutbox();
    const raw = new URL(req.url).searchParams.get('after');
    const cursor = raw ? new Date(raw) : null;
    const messages = await listVisitorMessages(store.tenantId, visitorId, cursor && !Number.isNaN(cursor.getTime()) ? cursor : null);
    return json({ store: { name: store.name }, messages });
  } catch (e) {
    await logError('api', e, { route: '/api/public/chat' });
    return fail(500, NOT_SENT);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  const limit = (opts: Omit<RateLimitOptions, 'failMode'>) => rateLimit(req, { ...opts, failMode: 'closed' });
  const byIp = await limit({ route: 'web.chat.send.ip', max: 120, windowSeconds: 60 });
  if (byIp) return byIp;

  // JSON only: a plain cross-site form cannot set this content type.
  if (!req.headers.get('content-type')?.startsWith('application/json')) return fail(415, BAD_REQUEST);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_CHARS * 4) return fail(413, BAD_REQUEST);

  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_CHARS) return fail(413, BAD_REQUEST);
    let body: { text?: unknown; clientId?: unknown };
    try { body = (parseJson(raw) as typeof body) ?? {}; } catch { return fail(400, BAD_REQUEST); }
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const clientId = typeof body.clientId === 'string' && CLIENT_ID_RE.test(body.clientId) ? body.clientId : null;
    if (!text || !clientId) return fail(400, BAD_REQUEST);
    if (text.length > MAX_MESSAGE_LENGTH) return fail(400, `الرسالة طويلة، أقصى حاجة ${MAX_MESSAGE_LENGTH} حرف.`);

    const { slug } = await params;
    const store = await resolveWebStore(slug);
    if (!store) return fail(404, NOT_FOUND);

    let visitorId = verifyVisitorToken(store.connectionId, readCookie(req.headers, VISITOR_COOKIE));
    let cookie: string | undefined;
    if (!visitorId) {
      const issued = createVisitorToken(store.connectionId);
      visitorId = issued.visitorId;
      cookie = visitorCookie(slug, issued.token);
    }

    for (const opts of [
      { route: 'web.chat.send.minute', subject: visitorId, max: 10, windowSeconds: 60 },
      { route: 'web.chat.send.day', subject: visitorId, max: 150, windowSeconds: 86_400 },
    ]) {
      const limited = await limit(opts);
      if (limited) return limited;
    }
    // A first message creates a customer, so new visitors are limited separately, per IP and per store.
    if (!(await findVisitor(store.tenantId, visitorId))) {
      for (const opts of [
        { route: 'web.chat.new', max: 30, windowSeconds: 3600 },
        { route: 'web.chat.new.store', subject: store.tenantId, max: 200, windowSeconds: 86_400 },
      ]) {
        const limited = await limit(opts);
        if (limited) return limited;
      }
    }
    // Whole-store ceiling: dropping the cookie or changing IP must not drain the merchant's credits.
    const byStore = await limit({ route: 'web.chat.send.store', subject: store.tenantId, max: 2000, windowSeconds: 86_400 });
    if (byStore) return byStore;

    // The message is stored now; the assistant answers after the response, so the visitor can keep writing.
    let answer: (() => Promise<void>) | undefined;
    const result = await processInboundWith(async (m) => { answer = () => defaultEnqueueReply(m); })('web', [{
      providerMessageId: `${visitorId}:${clientId}`,
      externalUserId: visitorId,
      externalUserName: 'زائر الموقع',
      kind: 'text',
      text,
      receivedAt: new Date(),
      channelExternalId: store.externalId,
    }]);
    // Why a message was refused (moderation, plan limit) is not disclosed to the visitor.
    if (result.dropped) return fail(422, NOT_SENT, cookie);

    after(async () => {
      await answer?.();
      try { await drainOutbox({ limit: 10 }); } catch { console.error('after drain failed'); }
    });
    return json({ ok: true }, 200, cookie);
  } catch (e) {
    await logError('api', e, { route: '/api/public/chat' });
    return fail(500, NOT_SENT);
  }
}

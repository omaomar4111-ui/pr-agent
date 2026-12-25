import { NextResponse } from 'next/server';
import { cleanText, forbidden, invalidRequest, readJson, sessionTenant, unauthorized } from '@/lib/apiAuth';
import { rateLimit } from '@/lib/rateLimit';
import { logError } from '@/lib/observability/logger';
import { getSiteUrl } from '@/lib/seo';
import { connectAssets, findAssets, MetaError } from '@/lib/channels/metaConnect';

export const maxDuration = 60;

/** find: what these two keys open. connect: link the chosen ones. The keys are never returned or logged. */
export async function POST(req: Request) {
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();
  const limited = await rateLimit(req, { route: 'channels.meta', subject: ctx.tenantId, max: 30, windowSeconds: 3600, failMode: 'closed' });
  if (limited) return limited;
  const body = await readJson(req);
  const token = cleanText(body?.token, 1000);
  const secret = cleanText(body?.secret, 100);
  if (!token || !secret || /\s/.test(token) || !/^[0-9a-f]{32}$/i.test(secret)) return NextResponse.json({ success: false, error: 'bad_format' }, { status: 400 });
  try {
    if (body?.action === 'find') {
      const { assets } = await findAssets(token, secret);
      return NextResponse.json({ success: true, assets: assets.map(({ provider, id, label }) => ({ provider, id, label })) });
    }
    if (body?.action === 'connect' && Array.isArray(body.picks) && body.picks.length && body.picks.length <= 50) {
      const pin = cleanText(body.pin, 6) ?? undefined;
      if (body.pin && !/^\d{6}$/.test(pin ?? '')) return NextResponse.json({ success: false, error: 'bad_pin' }, { status: 400 });
      const origin = getSiteUrl();
      const done = await connectAssets({ tenantId: ctx.tenantId, token, secret, origin, pin, picks: body.picks.map((p: { provider?: unknown; id?: unknown }) => ({ provider: String(p?.provider), id: String(p?.id) })) });
      return NextResponse.json({ success: true, ...done });
    }
    return invalidRequest();
  } catch (e) {
    if (e instanceof MetaError) return NextResponse.json({ success: false, error: e.code }, { status: e.code === 'meta_down' ? 502 : 400 });
    await logError('api', new Error('meta connect failed'), { route: '/api/channels/meta' });
    return NextResponse.json({ success: false, error: 'internal_error' }, { status: 500 });
  }
}

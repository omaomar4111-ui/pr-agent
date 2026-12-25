import { NextResponse } from 'next/server';
import { forbidden, invalidRequest, readJson, sessionTenant, unauthorized } from '@/lib/apiAuth';
import { syncLinks } from '@/lib/channels/link';
import { connectUrl, ensureProfile, ensureWebhook, historyStatus, isLinkPlatform, listAccounts, maxAccounts, PREFIX, zernioEnabled, ZernioError } from '@/lib/channels/zernio';
import { logError } from '@/lib/observability/logger';
import { rateLimit } from '@/lib/rateLimit';
import { getSiteUrl } from '@/lib/seo';
import { supabaseAdmin } from '@/lib/supabaseClient';

export const maxDuration = 60;
const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

export async function GET() {
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  if (!zernioEnabled()) return NextResponse.json({ success: true, enabled: false });
  const { data } = await supabaseAdmin.from('channel_connections').select('external_id, reply_all')
    .eq('tenant_id', ctx.tenantId).eq('provider', 'cloud_api').eq('status', 'active').like('external_id', `${PREFIX}%`).limit(1).maybeSingle();
  const history = data ? await historyStatus(data.external_id.slice(PREFIX.length)).catch(() => null) : null;
  return NextResponse.json({ success: true, enabled: true, whatsapp: data ? { replyAll: data.reply_all, history } : null });
}

/** start: the sign-in page of one platform. sync: after coming back, see what is really linked. */
export async function POST(req: Request) {
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  if (ctx.role !== 'owner' && ctx.role !== 'admin') return forbidden();
  if (!zernioEnabled()) return fail('not_ready', 503);
  const limited = await rateLimit(req, { route: 'channels.link', subject: ctx.tenantId, max: 40, windowSeconds: 3600, failMode: 'closed' });
  if (limited) return limited;
  const body = await readJson(req);
  try {
    if (body?.action === 'sync') return NextResponse.json({ success: true, ...(await syncLinks(ctx.tenantId)) });
    if (body?.action === 'who' && typeof body.replyAll === 'boolean') {
      const saved = await supabaseAdmin.from('channel_connections').update({ reply_all: body.replyAll }).eq('tenant_id', ctx.tenantId).eq('provider', 'cloud_api').like('external_id', `${PREFIX}%`);
      return saved.error ? fail('link_failed', 500) : NextResponse.json({ success: true });
    }
    if (body?.action === 'start' && isLinkPlatform(body.platform)) {
      const site = getSiteUrl();
      if ((await listAccounts()).length >= maxAccounts()) return fail('full', 409);
      await ensureWebhook(`${site}/api/webhooks/zernio`);
      const url = await connectUrl(body.platform, await ensureProfile(ctx.tenantId), `${site}/channels?linked=${body.platform}`);
      return NextResponse.json({ success: true, url });
    }
    return invalidRequest();
  } catch (e) {
    const known = e instanceof ZernioError ? e : null;
    await logError('api', new Error(known?.message ?? 'channel link failed'), { route: '/api/channels/link' });
    return known?.status === 402 ? fail('full', 409) : fail('link_failed', 502);
  }
}

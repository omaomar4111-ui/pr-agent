import { NextResponse } from 'next/server';
import { canWrite, cleanText, forbidden, invalidRequest, readJson, sessionTenant, unauthorized } from '@/lib/apiAuth';
import { cleanDetails } from '@/lib/catalog/details';
import { assist, tenantTrade } from '@/lib/catalog/store';
import { rateLimit } from '@/lib/rateLimit';

export const maxDuration = 60;

/** Suggestions while the merchant writes a product or service. The form works without them. */
export async function POST(req: Request) {
  const ctx = await sessionTenant();
  if (!ctx) return unauthorized();
  if (!canWrite(ctx)) return forbidden();
  const limited = await rateLimit(req, { route: 'catalog.assist', subject: ctx.tenantId, max: 150, windowSeconds: 3600, failMode: 'closed' });
  if (limited) return limited;

  const b = await readJson(req);
  const name = cleanText(b?.name, 200);
  if (!b || (b.action !== 'offers' && !name)) return invalidRequest();
  try {
    const trade = await tenantTrade(ctx.tenantId);
    switch (b.action) {
      case 'offers':
        return NextResponse.json({ success: true, names: (await assist.trade(trade)).offers });
      case 'names':
        return NextResponse.json({ success: true, names: await assist.names(trade, name!) });
      case 'questions':
        return NextResponse.json({ success: true, ...(await assist.questions(trade, name!)) });
      case 'compose': {
        const { answers } = cleanDetails(b.details);
        if (!answers.length) return invalidRequest();
        return NextResponse.json({ success: true, text: await assist.compose(trade, name!, answers) });
      }
      default:
        return invalidRequest();
    }
  } catch {
    return NextResponse.json({ success: false, error: 'assist_failed' }, { status: 503 });
  }
}

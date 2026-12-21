import { timingSafeEqual } from 'node:crypto';
import { buildErrorReport, defaultErrorStore, logError } from '@/lib/observability/logger';

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get('authorization');
  if (!secret || !header) return false; // fail closed
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request): Promise<Response> {
  if (!authorized(req)) return new Response('unauthorized', { status: 401 });
  try {
    return Response.json(await buildErrorReport(defaultErrorStore(), new Date()));
  } catch (e) {
    await logError('cron', e, { route: '/api/cron/error-report' });
    return new Response('error', { status: 500 });
  }
}

export const GET = run;
export const POST = run;

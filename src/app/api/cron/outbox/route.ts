import { timingSafeEqual } from 'node:crypto';
import { drainOutbox } from '@/lib/outbox/drain';

export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get('authorization');
  if (!secret || !header) return false; // fail closed when the secret is not configured
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request): Promise<Response> {
  if (!authorized(req)) return new Response('unauthorized', { status: 401 });
  try {
    const r = await drainOutbox({ limit: 25 });
    return Response.json(r);
  } catch {
    console.error('outbox drain failed');
    return new Response('error', { status: 500 });
  }
}

// GET (Vercel-style cron) and POST (pg_net) are both accepted.
export const GET = run;
export const POST = run;

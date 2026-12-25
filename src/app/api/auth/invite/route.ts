import { NextResponse } from 'next/server';
import { getSessionUser, type SessionUser } from '@/lib/admin/platformOwner';
import { normalizeEmail, pendingInvite, signupMerchant, type SignupClient } from '@/lib/auth/signup';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { forbidden, invalidRequest, readJson, unauthorized } from '@/lib/apiAuth';
import { rateLimit } from '@/lib/rateLimit';
import { logError } from '@/lib/observability/logger';

const client = () => supabaseAdmin as unknown as SignupClient;

/** True when a browser says the request comes from another site, or a write does not prove it is ours. */
function crossSite(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return true;
  if (req.method === 'GET') return false;
  if (!req.headers.get('content-type')?.startsWith('application/json')) return true;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    return new URL(req.headers.get('origin') ?? '').host !== host;
  } catch {
    return true;
  }
}

/** Who is asking comes from the session only. Returns the answer to send back when the request is refused. */
async function visitor(req: Request): Promise<Response | (SessionUser & { email: string })> {
  if (crossSite(req)) return forbidden();
  const user = await getSessionUser();
  const email = normalizeEmail(user?.email);
  if (!user || !email) return unauthorized();
  const limited = await rateLimit(req, { route: 'auth.invite', subject: user.userId, max: 60, windowSeconds: 3600, failMode: 'closed' });
  return limited ?? { userId: user.userId, email };
}

async function failed() {
  await logError('api', new Error('invite request failed'), { route: '/api/auth/invite' });
  return NextResponse.json({ error: 'internal_error' }, { status: 500 });
}

export async function GET(req: Request) {
  const who = await visitor(req);
  if (who instanceof Response) return who;
  try {
    return NextResponse.json({ invite: await pendingInvite(client(), who.userId, who.email) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return failed();
  }
}

/** The person's answer to the invite they were shown: { memberId, accept }. */
export async function POST(req: Request) {
  const who = await visitor(req);
  if (who instanceof Response) return who;
  const body = await readJson(req);
  if (typeof body?.memberId !== 'string' || typeof body.accept !== 'boolean') return invalidRequest();
  try {
    const invite = await pendingInvite(client(), who.userId, who.email);
    if (invite?.memberId !== body.memberId) return NextResponse.json({ error: 'invite_changed' }, { status: 409 });
    if (body.accept) {
      const joined = await signupMerchant(client(), who.email, { accept: true });
      // An invite withdrawn in this very moment leaves a new shop of their own, which needs setting up.
      return NextResponse.json({ next: joined.created ? '/onboarding' : '/dashboard' });
    }
    const { error } = await client().rpc('decline_invite', { p_user_id: who.userId, p_email: who.email, p_member_id: invite.memberId });
    if (error) return failed();
    const after = await signupMerchant(client(), who.email);
    return NextResponse.json({ next: after.invite ? '/join' : '/onboarding' });
  } catch {
    return failed();
  }
}

import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/auth/session';
import { needsRefresh } from '@/lib/auth/refresh';

const MERCHANT_PAGES = /^\/(onboarding|join|dashboard|inbox|catalog|channels|settings)(\/|$)/;

/**
 * Sends a visitor without a usable session from a merchant page to the login page. Run it after the session
 * refresh. This is navigation only: every API still verifies the user itself.
 */
export function gate(request: NextRequest): NextResponse | null {
  if (!MERCHANT_PAGES.test(request.nextUrl.pathname)) return null;
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  if (access && !needsRefresh(access)) return null;
  // A refresh cookie that is still here means the refresh failed for a passing reason.
  if (request.cookies.get(REFRESH_COOKIE)?.value) return null;
  const res = NextResponse.redirect(new URL('/login', request.url));
  res.headers.set('Cache-Control', 'private, no-store');
  return res;
}

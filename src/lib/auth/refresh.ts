/**
 * Keeps a signed-in session alive: when the access token is missing or about to expire and a
 * refresh cookie exists, exchange it and update both the current request and the browser cookies.
 * The token expiry is read only to decide when to refresh; identity is still verified by
 * getTenantContext.
 */
import { decodeJwt } from 'jose';
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, setSessionCookies, type SessionTokens } from '@/lib/auth/session';

const EXPIRY_MARGIN_SECONDS = 60;
/** Error codes that mean this refresh token can never work again. */
const ENDED = new Set(['refresh_token_not_found', 'session_not_found', 'session_expired', 'user_banned', 'user_not_found']);

export type RefreshResult =
  | { status: 'ok'; tokens: SessionTokens }
  | { status: 'ended' }
  | { status: 'unavailable' };

export function needsRefresh(accessToken: string | undefined, nowMs: number = Date.now()): boolean {
  if (!accessToken) return true;
  try {
    const { exp } = decodeJwt(accessToken);
    return typeof exp !== 'number' || exp - nowMs / 1000 <= EXPIRY_MARGIN_SECONDS;
  } catch {
    return true;
  }
}

export async function exchangeRefreshToken(refreshToken: string): Promise<RefreshResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return { status: 'unavailable' };
  try {
    const res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    const body = await res.json();
    if (res.ok && body?.access_token && body?.refresh_token) {
      return {
        status: 'ok',
        tokens: { accessToken: body.access_token, refreshToken: body.refresh_token, expiresIn: body.expires_in ?? 3600 },
      };
    }
    return ENDED.has(body?.error_code) ? { status: 'ended' } : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function refreshSessionCookies(
  request: NextRequest,
  exchange: (token: string) => Promise<RefreshResult> = exchangeRefreshToken,
): Promise<NextResponse> {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken || !needsRefresh(request.cookies.get(ACCESS_COOKIE)?.value)) return NextResponse.next();

  const result = await exchange(refreshToken);
  if (result.status === 'unavailable') return NextResponse.next();

  if (result.status === 'ok') {
    request.cookies.set(ACCESS_COOKIE, result.tokens.accessToken);
    request.cookies.set(REFRESH_COOKIE, result.tokens.refreshToken);
  } else {
    request.cookies.delete(ACCESS_COOKIE);
    request.cookies.delete(REFRESH_COOKIE);
  }
  const response = NextResponse.next({ request: { headers: request.headers } });
  if (result.status === 'ok') {
    setSessionCookies(response, result.tokens);
  } else {
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

import { createClient } from '@supabase/supabase-js';

/**
 * Session cookies read by getTenantContext (it reads `sb-access-token`).
 * Tokens are only ever placed in HttpOnly cookies, never in a response body.
 */
export const ACCESS_COOKIE = 'sb-access-token';
export const REFRESH_COOKIE = 'sb-refresh-token';
const REFRESH_MAX_AGE = 60 * 60 * 24 * 30;

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface SessionAdminClient {
  auth: {
    admin: {
      generateLink(args: { type: 'magiclink'; email: string }): PromiseLike<{
        data: { properties?: { hashed_token?: string } | null } | null;
        error: { message?: string } | null;
      }>;
    };
  };
}

export type VerifyTokenHash = (tokenHash: string) => Promise<{
  session: { access_token: string; refresh_token: string; expires_in?: number } | null;
  error: { message?: string } | null;
}>;

/** Verifies a magiclink token hash with a throwaway, non-persisting anon client. */
export function defaultVerify(): VerifyTokenHash {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  return async (tokenHash) => {
    const { data, error } = await client.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });
    return { session: data?.session ?? null, error };
  };
}

/** Mints a real Supabase session for an existing auth user (by verified email). Never logs tokens. */
export async function mintSession(
  admin: SessionAdminClient,
  email: string,
  verify: VerifyTokenHash = defaultVerify(),
): Promise<SessionTokens> {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) throw new Error('session link generation failed');
  const { session, error: vErr } = await verify(hash);
  if (vErr || !session?.access_token || !session?.refresh_token) throw new Error('session verification failed');
  return { accessToken: session.access_token, refreshToken: session.refresh_token, expiresIn: session.expires_in ?? 3600 };
}

interface CookieSetter {
  cookies: {
    set(name: string, value: string, opts: Record<string, unknown>): unknown;
  };
}

function base(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

export function setSessionCookies(res: CookieSetter, t: SessionTokens): void {
  res.cookies.set(ACCESS_COOKIE, t.accessToken, base(t.expiresIn));
  res.cookies.set(REFRESH_COOKIE, t.refreshToken, base(REFRESH_MAX_AGE));
}

export function clearSessionCookies(res: CookieSetter): void {
  res.cookies.set(ACCESS_COOKIE, '', base(0));
  res.cookies.set(REFRESH_COOKIE, '', base(0));
  res.cookies.set('active_tenant_id', '', base(0));
}

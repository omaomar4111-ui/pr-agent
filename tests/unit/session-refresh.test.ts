import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { exchangeRefreshToken, needsRefresh, refreshSessionCookies } from '@/lib/auth/refresh';

const jwt = (exp: number) => `x.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.y`;
const soon = () => Math.floor(Date.now() / 1000) + 10;
const later = () => Math.floor(Date.now() / 1000) + 3000;
const req = (cookie: string) => new NextRequest('http://localhost/dashboard', { headers: { cookie } });
const tokens = { accessToken: 'new-access', refreshToken: 'new-refresh', expiresIn: 3600 };

describe('session refresh', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('decides by expiry', () => {
    expect(needsRefresh(undefined)).toBe(true);
    expect(needsRefresh(jwt(soon()))).toBe(true);
    expect(needsRefresh(jwt(later()))).toBe(false);
  });

  it('does nothing without a refresh cookie or while the access token is fresh', async () => {
    const exchange = vi.fn();
    await refreshSessionCookies(req(''), exchange);
    await refreshSessionCookies(req(`sb-access-token=${jwt(later())}; sb-refresh-token=r`), exchange);
    expect(exchange).not.toHaveBeenCalled();
  });

  it('renews both cookies and hands the new token to the current request', async () => {
    const request = req('sb-refresh-token=old');
    const exchange = vi.fn().mockResolvedValue({ status: 'ok', tokens });
    const res = await refreshSessionCookies(request, exchange);
    expect(exchange).toHaveBeenCalledWith('old');
    expect(request.cookies.get('sb-access-token')?.value).toBe('new-access');
    expect(res.cookies.get('sb-access-token')?.value).toBe('new-access');
    expect(res.cookies.get('sb-refresh-token')).toMatchObject({ value: 'new-refresh', httpOnly: true, maxAge: 2592000 });
    expect(res.headers.get('x-middleware-request-cookie')).toContain('new-access');
  });

  it('clears an ended session and keeps cookies on a temporary failure', async () => {
    const ended = await refreshSessionCookies(req('sb-refresh-token=old'), async () => ({ status: 'ended' }));
    expect(ended.cookies.get('sb-refresh-token')?.value).toBe('');
    const down = await refreshSessionCookies(req('sb-refresh-token=old'), async () => ({ status: 'unavailable' }));
    expect(down.cookies.getAll()).toHaveLength(0);
  });

  it('maps the token endpoint answers', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    const answer = (status: number, body: unknown) =>
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
    answer(200, { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600 });
    expect(await exchangeRefreshToken('r')).toEqual({ status: 'ok', tokens });
    answer(400, { error_code: 'refresh_token_not_found' });
    expect((await exchangeRefreshToken('r')).status).toBe('ended');
    answer(500, {});
    expect((await exchangeRefreshToken('r')).status).toBe('unavailable');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('net')));
    expect((await exchangeRefreshToken('r')).status).toBe('unavailable');
  });
});

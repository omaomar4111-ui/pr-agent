import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST as sendOtp, PUT as verifyOtp } from '@/app/api/auth/otp/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { devMemoryStore } from '@/lib/rateLimit';
import { signupMerchant } from '@/lib/auth/signup';

const mint = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ isSupabaseConfigured: () => true, supabaseAdmin: {} }));
vi.mock('@/lib/auth/signup', () => ({ signupMerchant: vi.fn().mockResolvedValue({ userId: 'u1', tenantId: 't1', created: false }) }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/auth/session', async (orig) => ({ ...(await orig<typeof import('@/lib/auth/session')>()), mintSession: mint }));

const AT = 'access-token-AAA';
const RT = 'refresh-token-BBB';
const req = (method: string, body: unknown, ip: string) =>
  new Request('http://localhost/api/auth/otp', {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });

async function issueCode(email: string, ip: string): Promise<string> {
  const res = await sendOtp(req('POST', { email }, ip));
  return (await res.json()).fallbackCode as string;
}

describe('OTP login session', () => {
  beforeEach(() => {
    devMemoryStore.reset();
    mint.mockReset().mockResolvedValue({ accessToken: AT, refreshToken: RT, expiresIn: 3600 });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('sets HttpOnly SameSite=Lax session cookies on success and keeps tokens out of the body', async () => {
    const code = await issueCode('a@example.com', '1.1.1.1');
    const res = await verifyOtp(req('PUT', { email: 'a@example.com', code }, '1.1.1.1'));
    expect(res.status).toBe(200);
    const access = res.cookies.get('sb-access-token');
    const refresh = res.cookies.get('sb-refresh-token');
    expect(access?.value).toBe(AT);
    expect(refresh?.value).toBe(RT);
    for (const c of [access, refresh]) {
      expect(c?.httpOnly).toBe(true);
      expect(c?.sameSite).toBe('lax');
      expect(c?.path).toBe('/');
      expect(c?.maxAge).toBeGreaterThan(0);
    }
    const text = await res.text();
    expect(text).not.toContain(AT);
    expect(text).not.toContain(RT);
  });

  it('says where to go next: the invite page only when an invite waits', async () => {
    const next = async (email: string, ip: string) => {
      const code = await issueCode(email, ip);
      return (await (await verifyOtp(req('PUT', { email, code }, ip))).json()).next;
    };
    expect(await next('e@example.com', '5.5.5.5')).toBe('/onboarding');
    vi.mocked(signupMerchant).mockResolvedValueOnce({ userId: 'u1', tenantId: null, created: false, invite: { memberId: 'm1', shop: 's' } });
    expect(await next('f@example.com', '6.6.6.6')).toBe('/join');
  });

  it('sets no cookies on a wrong code', async () => {
    await issueCode('b@example.com', '2.2.2.2');
    const res = await verifyOtp(req('PUT', { email: 'b@example.com', code: '000000' }, '2.2.2.2'));
    expect(res.status).toBe(400);
    expect(res.cookies.get('sb-access-token')).toBeUndefined();
    expect(mint).not.toHaveBeenCalled();
  });

  it('does not accept the same code twice (state deleted)', async () => {
    const code = await issueCode('c@example.com', '3.3.3.3');
    await verifyOtp(req('PUT', { email: 'c@example.com', code }, '3.3.3.3'));
    const again = await verifyOtp(req('PUT', { email: 'c@example.com', code }, '3.3.3.3'));
    expect(again.status).toBe(400);
  });

  it('fails without cookies if the session cannot be minted', async () => {
    mint.mockRejectedValue(new Error('boom'));
    const code = await issueCode('d@example.com', '4.4.4.4');
    const res = await verifyOtp(req('PUT', { email: 'd@example.com', code }, '4.4.4.4'));
    expect(res.status).toBe(500);
    expect(res.cookies.get('sb-access-token')).toBeUndefined();
  });

  it('logout clears the cookies', async () => {
    const res = await logout();
    expect(res.status).toBe(200);
    for (const n of ['sb-access-token', 'sb-refresh-token']) {
      const c = res.cookies.get(n);
      expect(c?.value).toBe('');
      expect(c?.maxAge).toBe(0);
      expect(c?.httpOnly).toBe(true);
    }
  });
});

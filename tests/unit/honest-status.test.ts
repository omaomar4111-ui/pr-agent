import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/auth/otp/route';
import { GET } from '@/app/api/health/route';

const { sendMail, issue } = vi.hoisted(() => ({ sendMail: vi.fn(), issue: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }));
vi.mock('@/lib/rateLimit', () => ({ rateLimit: async () => null }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/auth/otpStore', () => ({ otpStore: () => ({ issue }), OtpStoreError: class extends Error {} }));
vi.mock('@/lib/supabaseClient', () => ({ isSupabaseConfigured: () => true, supabaseAdmin: {} }));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('login code email', () => {
  const send = () => POST(new Request('http://localhost/api/auth/otp', { method: 'POST', body: JSON.stringify({ email: 'a@example.com' }) }));
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('OTP_PEPPER_SECRET', 'p');
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('GMAIL_USER', 'u@example.com');
    vi.stubEnv('GMAIL_APP_PASSWORD', 'x');
    issue.mockResolvedValue('ok');
    sendMail.mockReset();
  });

  it('reports success only when the email was accepted', async () => {
    sendMail.mockResolvedValue({});
    expect((await send()).status).toBe(200);
  });

  it('answers 502 and logs the provider code, not the address, when sending fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    sendMail.mockRejectedValue(Object.assign(new Error('bad login for u@example.com'), { code: 'EAUTH' }));
    const res = await send();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: 'otp_delivery_failed' });
    expect(log.mock.calls.flat().join(' ')).toContain('EAUTH');
    expect(log.mock.calls.flat().join(' ')).not.toContain('u@example.com');
  });
});

describe('health', () => {
  const get = () => GET(new Request('http://localhost/api/health'));
  it('is degraded when the database cannot be reached', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example.com');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    const res = await get();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ status: 'degraded', database: 'unreachable' });
  });
  it('is ok when the database answers', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example.com');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 401 }));
    expect((await get()).status).toBe(200);
  });
});

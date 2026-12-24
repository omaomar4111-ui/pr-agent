import { afterEach, describe, expect, it, vi } from 'vitest';
import { serverSecret } from '@/lib/serverSecret';
import { decryptSecret, encryptSecret } from '@/lib/crypto';

afterEach(() => vi.unstubAllEnvs());

describe('serverSecret', () => {
  it('prefers the explicit env var', () => {
    vi.stubEnv('OTP_PEPPER_SECRET', 'explicit');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'root');
    expect(serverSecret('OTP_PEPPER_SECRET')).toBe('explicit');
  });

  it('derives a stable, distinct 32-byte value per name', () => {
    vi.stubEnv('OTP_PEPPER_SECRET', '');
    vi.stubEnv('CHANNEL_SECRET_KEY', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'root');
    const a = serverSecret('OTP_PEPPER_SECRET')!;
    expect(a).toBe(serverSecret('OTP_PEPPER_SECRET'));
    expect(a).not.toBe(serverSecret('CHANNEL_SECRET_KEY'));
    expect(Buffer.from(a, 'base64')).toHaveLength(32);
    expect(decryptSecret(encryptSecret('x'))).toBe('x');
  });

  it('is undefined without any root', () => {
    vi.stubEnv('OTP_PEPPER_SECRET', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    expect(serverSecret('OTP_PEPPER_SECRET')).toBeUndefined();
  });
});

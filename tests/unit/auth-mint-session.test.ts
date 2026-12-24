import { describe, it, expect, vi } from 'vitest';
import { mintSession } from '@/lib/auth/session';

const admin = (hash: string | undefined) => ({
  auth: { admin: { generateLink: vi.fn().mockResolvedValue({ data: { properties: { hashed_token: hash } }, error: null }) } },
});

describe('mintSession', () => {
  it('exchanges the generated link hash for tokens', async () => {
    const verify = vi.fn().mockResolvedValue({ session: { access_token: 'a', refresh_token: 'r', expires_in: 100 }, error: null });
    const t = await mintSession(admin('h'), 'x@example.com', verify);
    expect(verify).toHaveBeenCalledWith('h');
    expect(t).toEqual({ accessToken: 'a', refreshToken: 'r', expiresIn: 100 });
  });
  it('throws without leaking details when the link or verify fails', async () => {
    await expect(mintSession(admin(undefined), 'x@example.com', vi.fn())).rejects.toThrow('session link generation failed');
    const bad = vi.fn().mockResolvedValue({ session: null, error: { message: 'secret-detail' } });
    await expect(mintSession(admin('h'), 'x@example.com', bad)).rejects.toThrow('session verification failed');
  });
});

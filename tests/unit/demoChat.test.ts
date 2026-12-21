import { describe, it, expect, vi, beforeEach } from 'vitest';

const deductCredits = vi.fn();
const recordActiveContactInteraction = vi.fn();
const supabaseFrom = vi.hoisted(() => vi.fn());

vi.mock('@/lib/creditLedger', () => ({ deductCredits, recordActiveContactInteraction }));
vi.mock('@/lib/supabaseClient', () => ({ supabaseAdmin: { from: supabaseFrom } }));

import { POST } from '@/app/api/chat/route';
import { DEMO_TENANT_ID, RATE_LIMIT_MAX } from '@/lib/demoRateLimit';
import { devMemoryStore } from '@/lib/rateLimit';
const resetRateLimit = () => devMemoryStore.reset();

function req(body: unknown, ip = '1.1.1.1') {
  return new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `${ip}, 10.0.0.1` },
    body: JSON.stringify(body),
  }) as unknown as import('next/server').NextRequest;
}

describe('public demo chat', () => {
  beforeEach(() => {
    resetRateLimit();
    vi.clearAllMocks();
    vi.stubEnv('GEMINI_API_KEY', '');
  });

  it('ignores body tenantId, never touches credits or DB', async () => {
    const res = await POST(req({ message: 'مرحبا', tenantId: 'other', customerId: 'c1' }));
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.reply).toBeTruthy();
    expect(data.tenant).toBe(DEMO_TENANT_ID);
    expect(data.demo).toBe(true);
    expect(JSON.stringify(data)).not.toContain('other');
    expect(deductCredits).not.toHaveBeenCalled();
    expect(recordActiveContactInteraction).not.toHaveBeenCalled();
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it('returns 429 on the request after the limit from the same IP', async () => {
    for (let i = 0; i < RATE_LIMIT_MAX; i++) {
      expect((await POST(req({ message: 'سعر' }))).status).toBe(200);
    }
    const res = await POST(req({ message: 'سعر' }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBeTruthy();
  });

  it('does not limit a different IP', async () => {
    for (let i = 0; i < RATE_LIMIT_MAX + 1; i++) await POST(req({ message: 'x' }, '2.2.2.2'));
    expect((await POST(req({ message: 'x' }, '3.3.3.3'))).status).toBe(200);
  });
});

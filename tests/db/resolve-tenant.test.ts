import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

let row: Record<string, unknown> | null = null;
const calls: Array<[string, string]> = [];
vi.mock('@/lib/supabaseClient', () => {
  const builder = {
    select: () => builder,
    eq: (c: string, v: string) => { calls.push([c, v]); return builder; },
    maybeSingle: async () => ({ data: row, error: null }),
  };
  return { supabaseAdmin: { from: () => builder } };
});

import { resolveChannelConnection } from '@/lib/channels/resolveTenant';
import { encryptSecret } from '@/lib/crypto';

beforeEach(() => {
  process.env.CHANNEL_SECRET_KEY = randomBytes(32).toString('base64');
  row = null;
  calls.length = 0;
});

describe('resolveChannelConnection', () => {
  it('returns null for unknown connection', async () => {
    expect(await resolveChannelConnection('evolution', 'غير-موجود')).toBeNull();
  });

  it('looks up by provider and external id and decrypts credentials', async () => {
    row = {
      id: 'c1', tenant_id: 't1', provider: 'cloud_api', external_id: 'p1', status: 'active',
      credentials_enc: encryptSecret(JSON.stringify({ accessToken: 'tok' })),
    };
    const c = await resolveChannelConnection('cloud_api', 'p1');
    expect(c).toEqual({ id: 'c1', tenantId: 't1', provider: 'cloud_api', externalId: 'p1', credentials: { accessToken: 'tok' }, status: 'active' });
    expect(calls).toContainEqual(['provider', 'cloud_api']);
    expect(calls).toContainEqual(['external_id', 'p1']);
  });

  it('returns null for empty externalId', async () => {
    expect(await resolveChannelConnection('cloud_api', '')).toBeNull();
  });
});

describe('channel_connections migration', () => {
  const dir = join(process.cwd(), 'supabase', 'migrations');
  const f = readdirSync(dir).find((x) => x.endsWith('_channel_connections.sql'));
  const sql = f ? readFileSync(join(dir, f), 'utf8') : '';
  it('exists with unique key, RLS, encrypted column and no plaintext credentials column', () => {
    expect(f).toBeTruthy();
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS (public\.)?channel_connections/i);
    expect(sql).toMatch(/UNIQUE\s*\(\s*provider\s*,\s*external_id\s*\)/i);
    expect(sql).toMatch(/credentials_enc\s+text/i);
    expect(sql).not.toMatch(/\bcredentials\s+(jsonb|text|json)/i);
    expect(sql).toMatch(/ALTER TABLE (public\.)?channel_connections ENABLE ROW LEVEL SECURITY/i);
  });
});

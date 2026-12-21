import { describe, it, expect } from 'vitest';
// @ts-expect-error plain .mjs script without types
import { findMocks, loadSources } from '../../scripts/check-no-mocks.mjs';

const f = (text: string) => [{ name: 'x.ts', text }];

describe('check-no-mocks', () => {
  it('flags known mock patterns', () => {
    for (const bad of [
      "const mockMacros = [];",
      "const t = supabase.eq('id','demo-tenant-id');",
      "const x = Math.random();",
      "const id = `TENANT-${Date.now()}`;",
      "action === 'connect_mock'",
    ]) expect(findMocks(f(bad)).length).toBeGreaterThan(0);
  });
  it('accepts normal code', () => {
    expect(findMocks(f("const rows = await db.from('orders').select('*').eq('tenant_id', ctx.tenantId);"))).toEqual([]);
  });
  it('src/app/api is clean', () => {
    expect(findMocks(loadSources('src/app/api'))).toEqual([]);
  });
});

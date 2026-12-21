import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), 'supabase', 'migrations');
const sql = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');

const REQUIRED = [
  'tenants', 'team_members', 'customers', 'conversations', 'messages', 'orders',
  'order_items', 'products', 'payments', 'audit_logs', 'subscriptions',
  'credit_ledger', 'credit_reservations', 'active_contacts_meter',
];

describe('migrations schema', () => {
  for (const t of REQUIRED) {
    it(`creates table ${t} with RLS enabled`, () => {
      const create = new RegExp(`CREATE TABLE IF NOT EXISTS (?:public\\.)?${t}\\b`, 'i');
      const rls = new RegExp(`ALTER TABLE (?:public\\.)?${t} ENABLE ROW LEVEL SECURITY`, 'i');
      expect(sql).toMatch(create);
      expect(sql).toMatch(rls);
    });
  }
});

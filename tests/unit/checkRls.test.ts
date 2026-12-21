import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
// @ts-expect-error plain .mjs script without types
import { findTablesWithoutRls, loadMigrations } from '../../scripts/check-rls.mjs';

const f = (sql: string) => [{ name: 'a.sql', sql }];

describe('check-rls parser', () => {
  it('flags a table without RLS', () => {
    expect(findTablesWithoutRls(f('CREATE TABLE IF NOT EXISTS foo (id int);'))).toEqual(['foo']);
  });
  it('accepts RLS enabled in a later file, with public. prefix and mixed case', () => {
    const files = [
      { name: '1.sql', sql: 'create table public."Bar" (id int);' },
      { name: '2.sql', sql: 'ALTER TABLE IF EXISTS ONLY public.bar ENABLE ROW LEVEL SECURITY;' },
    ];
    expect(findTablesWithoutRls(files)).toEqual([]);
  });
  it('ignores commented-out statements and non-public schemas', () => {
    const sql = '-- CREATE TABLE ghost (id int);\n/* CREATE TABLE ghost2 (id int); */\nCREATE TABLE other.thing (id int);';
    expect(findTablesWithoutRls(f(sql))).toEqual([]);
  });
  it('forgets dropped tables', () => {
    expect(findTablesWithoutRls(f('CREATE TABLE a (id int); DROP TABLE IF EXISTS a;'))).toEqual([]);
  });
  it('passes on the real migrations', () => {
    const files = loadMigrations(join(process.cwd(), 'supabase/migrations'));
    expect(findTablesWithoutRls(files)).toEqual([]);
  });
});

describe('20261225_rls_policies.sql', () => {
  const sql = loadMigrations(join(process.cwd(), 'supabase/migrations')).find(
    (m: { name: string }) => m.name === '20261225_rls_policies.sql',
  )!.sql as string;
  it('pins search_path on SECURITY DEFINER helpers', () => {
    const defs = sql.match(/SECURITY DEFINER\s+SET search_path = public/g) ?? [];
    expect(defs.length).toBe((sql.replace(/--[^\n]*/g, '').match(/SECURITY DEFINER/g) ?? []).length);
  });
  it('is idempotent: every CREATE POLICY has a matching DROP POLICY IF EXISTS before it', () => {
    for (const m of sql.matchAll(/CREATE POLICY ("[^"]+"|\S+) ON (\S+)/g)) {
      const drop = `DROP POLICY IF EXISTS ${m[1]} ON ${m[2]};`;
      const at = sql.indexOf(drop);
      expect(at, drop).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThan(m.index!);
    }
  });
  it('gives clients no policy on channel_connections', () => {
    expect(sql).not.toMatch(/CREATE POLICY \S+ ON public\.channel_connections/);
    expect(sql).toMatch(/REVOKE ALL ON public\.channel_connections FROM anon, authenticated/);
  });
});

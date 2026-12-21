import { supabaseAdmin } from '@/lib/supabaseClient';

type Json = Record<string, unknown>;

/** Reads tenants.settings (jsonb) for ONE tenant. Caller passes the tenant from requireTenant(). */
export async function readTenantSettings(tenantId: string): Promise<Json> {
  const { data } = await supabaseAdmin.from('tenants').select('settings').eq('id', tenantId).maybeSingle();
  return ((data?.settings as Json | null) ?? {}) as Json;
}

/** Shallow-merges a patch into tenants.settings for ONE tenant. Returns false on DB error. */
export async function patchTenantSettings(tenantId: string, patch: Json): Promise<boolean> {
  const current = await readTenantSettings(tenantId);
  const { error } = await supabaseAdmin
    .from('tenants')
    .update({ settings: { ...current, ...patch } })
    .eq('id', tenantId);
  return !error;
}

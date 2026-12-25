import { supabaseAdmin } from '@/lib/supabaseClient';
import { encryptSecret } from '@/lib/crypto';

export interface WebStore {
  tenantId: string;
  name: string;
  connectionId: string;
  externalId: string;
}

const SLUG_RE = /^[A-Za-z0-9_-]{1,80}$/;

async function findConnection(tenantId: string) {
  const { data, error } = await supabaseAdmin
    .from('channel_connections')
    .select('id, tenant_id, external_id, status')
    .eq('provider', 'web')
    .eq('external_id', tenantId)
    .maybeSingle();
  if (error) throw new Error('web connection lookup failed');
  return data;
}

/** The store's web connection row, created when missing. */
export async function ensureWebConnection(tenantId: string) {
  const existing = await findConnection(tenantId);
  if (existing) return existing;
  const created = await supabaseAdmin.from('channel_connections').upsert(
    { tenant_id: tenantId, provider: 'web', external_id: tenantId, credentials_enc: encryptSecret('{}'), status: 'active' },
    { onConflict: 'provider,external_id', ignoreDuplicates: true },
  );
  if (created.error) throw new Error('web connection create failed');
  const conn = await findConnection(tenantId);
  if (!conn) throw new Error('web connection missing');
  return conn;
}

/**
 * Slug -> the store's web connection row (created on first use, external_id = tenant id).
 * Returns null for an unknown slug or a disconnected web channel. Reads only the store name.
 */
export async function resolveWebStore(slug: string): Promise<WebStore | null> {
  if (!SLUG_RE.test(slug)) return null;
  const tenant = await supabaseAdmin.from('tenants').select('id, name').eq('slug', slug).maybeSingle();
  if (tenant.error) throw new Error('store lookup failed');
  if (!tenant.data) return null;

  const conn = await ensureWebConnection(tenant.data.id);
  if (conn.status !== 'active') return null;
  return { tenantId: conn.tenant_id, name: tenant.data.name, connectionId: conn.id, externalId: conn.external_id };
}

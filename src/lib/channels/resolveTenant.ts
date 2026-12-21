import { supabaseAdmin } from '@/lib/supabaseClient';
import { decryptSecret } from '@/lib/crypto';

export type ProviderKind = 'cloud_api' | 'evolution';

export interface ChannelConnection {
  id: string;
  tenantId: string;
  provider: ProviderKind;
  externalId: string;
  credentials: Record<string, string>;
  status: 'pending' | 'active' | 'disconnected';
}

/** Tenant identity for webhooks comes only from here; unknown -> null (caller drops). */
export async function resolveChannelConnection(
  provider: ProviderKind,
  externalId: string,
): Promise<ChannelConnection | null> {
  if (!externalId) return null;
  const { data, error } = await supabaseAdmin
    .from('channel_connections')
    .select('id, tenant_id, provider, external_id, credentials_enc, status')
    .eq('provider', provider)
    .eq('external_id', externalId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: data.id,
    tenantId: data.tenant_id,
    provider: data.provider,
    externalId: data.external_id,
    credentials: JSON.parse(decryptSecret(data.credentials_enc)),
    status: data.status,
  };
}

import { decryptSecret, encryptSecret } from '@/lib/crypto';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { findProfile, LINK_KINDS, listAccounts, maxAccounts, PREFIX, zernio } from './zernio';

/** Makes our connections match what this shop really has linked at Zernio. Never trusts the browser. */
export async function syncLinks(tenantId: string): Promise<{ providers: string[]; full: boolean }> {
  const profile = await findProfile(tenantId);
  let accounts = profile ? await listAccounts(profile) : [];
  const { data, error } = await supabaseAdmin.from('channel_connections').select('id, external_id, status, credentials_enc').eq('tenant_id', tenantId).like('external_id', `${PREFIX}%`);
  if (error) throw new Error('connection lookup failed');
  // Two shops can pass the first check together. The place is counted again here, and an extra account is let go.
  let over = accounts.length ? (await listAccounts()).length - maxAccounts() : 0;
  const full = over > 0;
  for (const a of accounts.filter((x) => !data?.some((r) => r.external_id === PREFIX + x.id && r.status === 'active'))) {
    if (over-- <= 0) break;
    await zernio(`/accounts/${encodeURIComponent(a.id)}`, { method: 'DELETE' });
    accounts = accounts.filter((x) => x.id !== a.id);
  }
  const now = new Date().toISOString();
  for (const a of accounts) {
    const old = data?.find((r) => r.external_id === PREFIX + a.id);
    const status = a.ok ? 'active' : 'disconnected';
    // The first linking time is kept: it separates old contacts from new customers.
    const linkedAt = old && old.status !== 'disconnected' ? JSON.parse(decryptSecret(old.credentials_enc)).linkedAt : Date.now();
    const saved = await supabaseAdmin.from('channel_connections').upsert({
      tenant_id: tenantId, provider: LINK_KINDS[a.platform], external_id: PREFIX + a.id, label: a.label, status,
      credentials_enc: encryptSecret(JSON.stringify({ linkedAt })), updated_at: now,
    }, { onConflict: 'provider,external_id' });
    if (saved.error) throw new Error('connection save failed');
  }
  const gone = (data ?? []).filter((r) => r.status !== 'disconnected' && !accounts.some((a) => r.external_id === PREFIX + a.id)).map((r) => r.id);
  if (gone.length) await supabaseAdmin.from('channel_connections').update({ status: 'disconnected', updated_at: now }).in('id', gone);
  return { providers: accounts.filter((a) => a.ok).map((a) => LINK_KINDS[a.platform]), full };
}

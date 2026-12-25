import { randomInt } from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { decryptSecret, encryptSecret } from '@/lib/crypto';
import { logError } from '@/lib/observability/logger';
import { GRAPH, metaVerifyToken, type MetaKind } from './meta';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Asset { provider: MetaKind; id: string; label: string }
interface FullAsset extends Asset { accessToken: string; parentId: string; status?: string }
export class MetaError extends Error { constructor(public code: 'bad_token' | 'bad_secret' | 'meta_down') { super(code); } }

async function graph(path: string, token: string, body?: Record<string, unknown>): Promise<{ ok: boolean; data: any }> {
  let r: Response;
  try {
    r = await fetch(`${GRAPH}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new MetaError('meta_down');
  }
  if (r.status >= 500) throw new MetaError('meta_down');
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}
function storedKeys(enc: unknown): Record<string, string> | null {
  try {
    return JSON.parse(decryptSecret(String(enc)));
  } catch {
    return null;
  }
}
const ID = /^\d{5,30}$/;
const rows = (d: any): any[] => (Array.isArray(d?.data) ? d.data : []);

/**
 * One app has one secret, whichever shops use it. After a new one is verified, every connection of the
 * app gets it; otherwise their signed messages would be refused.
 */
async function shareSecret(appId: string, secret: string): Promise<void> {
  const { data, error } = await supabaseAdmin.from('channel_connections').select('id, credentials_enc').eq('app_id', appId);
  if (error) throw new Error('connection lookup failed');
  for (const c of rows({ data })) {
    const keys = storedKeys(c.credentials_enc);
    if (!keys || keys.appSecret === secret) continue;
    const up = await supabaseAdmin.from('channel_connections')
      .update({ credentials_enc: encryptSecret(JSON.stringify({ ...keys, appSecret: secret })), updated_at: new Date().toISOString() })
      .eq('id', c.id);
    if (up.error) throw new Error('connection update failed');
  }
}

/** Checks both keys, then finds every page, Instagram account and WhatsApp number they open. */
export async function findAssets(token: string, secret: string): Promise<{ appId: string; assets: FullAsset[] }> {
  const app = await graph('app?fields=id', token);
  const appId = String(app.data?.id ?? '');
  if (!app.ok || !ID.test(appId)) throw new MetaError('bad_token');
  const appToken = `${appId}|${secret}`;
  const info = await graph(`debug_token?input_token=${encodeURIComponent(token)}`, appToken);
  if (!info.ok) throw new MetaError('bad_secret');
  if (info.data?.data?.is_valid === false) throw new MetaError('bad_token');
  // Meta accepted this secret for this app. A failure here must not block the merchant who is connecting.
  await shareSecret(appId, secret).catch(() => logError('api', new Error('app secret update failed'), { meta: { appId } }));

  const assets: FullAsset[] = [];
  const pages = await graph('me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100', token);
  for (const p of rows(pages.data)) {
    if (!ID.test(String(p.id)) || !p.access_token) continue;
    assets.push({ provider: 'messenger', id: String(p.id), label: String(p.name ?? p.id), accessToken: p.access_token, parentId: String(p.id) });
    const ig = p.instagram_business_account;
    if (ig && ID.test(String(ig.id))) assets.push({ provider: 'instagram', id: String(ig.id), label: ig.username ? `@${ig.username}` : String(p.name), accessToken: p.access_token, parentId: String(p.id) });
  }

  const accounts = new Set<string>();
  for (const s of info.data?.data?.granular_scopes ?? [])
    if (String(s?.scope).startsWith('whatsapp_business')) for (const t of s.target_ids ?? []) accounts.add(String(t));
  if (!accounts.size) for (const w of rows((await graph('me/assigned_whatsapp_business_accounts?fields=id', token)).data)) accounts.add(String(w.id));
  for (const waba of [...accounts].filter((x) => ID.test(x)).slice(0, 20)) {
    const numbers = await graph(`${waba}/phone_numbers?fields=id,display_phone_number,verified_name,status`, token);
    for (const n of rows(numbers.data))
      if (ID.test(String(n.id))) assets.push({ provider: 'cloud_api', id: String(n.id), label: [n.display_phone_number, n.verified_name].filter(Boolean).join(' '), accessToken: token, parentId: waba, status: n.status });
  }
  return { appId, assets };
}

const WEBHOOK = {
  cloud_api: { object: 'whatsapp_business_account', fields: 'messages' },
  messenger: { object: 'page', fields: 'messages' },
  instagram: { object: 'instagram', fields: 'messages' },
} as const;

export type ConnectResult = Asset & { state: 'on' | 'taken' | 'webhook' | 'register' | 'pin' | 'failed' };

/** A WhatsApp number that Meta has not switched on yet. */
const needsRegister = (a: FullAsset) => a.provider === 'cloud_api' && !!a.status && a.status !== 'CONNECTED';
/** Meta: the two-step verification PIN does not match. */
const WRONG_PIN = 133005;

/** Points Meta's messages for one asset at us. Everything Meta allows by API is done here, so nobody copies links. */
async function subscribe(a: FullAsset, appId: string, secret: string, callback: string, pin: string | undefined): Promise<ConnectResult['state']> {
  const hook = await graph(`${appId}/subscriptions`, `${appId}|${secret}`, { ...WEBHOOK[a.provider], callback_url: callback, verify_token: metaVerifyToken(appId) });
  if (a.provider === 'cloud_api') {
    if (needsRegister(a)) {
      const reg = await graph(`${a.id}/register`, a.accessToken, { messaging_product: 'whatsapp', pin });
      if (!reg.ok) return Number(reg.data?.error?.code) === WRONG_PIN ? 'pin' : 'register';
    }
    const own = await graph(`${a.parentId}/subscribed_apps`, a.accessToken, {});
    if (!own.ok) return 'failed';
  } else {
    const page = await graph(`${a.parentId}/subscribed_apps`, a.accessToken, { subscribed_fields: 'messages' });
    if (!page.ok) return 'failed';
  }
  return hook.ok ? 'on' : 'webhook';
}

interface Found { id: string; tenant_id: string; status: string; credentials_enc: string }

async function lookup(a: FullAsset): Promise<Found | null> {
  const found = await supabaseAdmin.from('channel_connections').select('id, tenant_id, status, credentials_enc').eq('provider', a.provider).eq('external_id', a.id).maybeSingle();
  if (found.error) throw new Error('connection lookup failed');
  return found.data;
}

/** Another shop is using it. */
const heldByOther = (found: Found | null, tenantId: string) => !!found && found.tenant_id !== tenantId && found.status !== 'disconnected';

async function save(tenantId: string, a: FullAsset, appId: string, secret: string, pin: string | undefined, status: 'active' | 'pending'): Promise<boolean> {
  const row = {
    tenant_id: tenantId, provider: a.provider, external_id: a.id, app_id: appId, label: a.label.slice(0, 120), status,
    credentials_enc: encryptSecret(JSON.stringify({ accessToken: a.accessToken, appSecret: secret, ...(a.provider === 'cloud_api' ? { pin } : {}) })),
    updated_at: new Date().toISOString(),
  };
  // Read again: Meta's calls take long enough for another shop to get there first.
  const found = await lookup(a);
  if (heldByOther(found, tenantId)) return false;
  if (found?.tenant_id === tenantId) {
    const up = await supabaseAdmin.from('channel_connections').update(row).eq('id', found.id);
    if (up.error) throw new Error('connection update failed');
    return true;
  }
  if (found) {
    // Another shop let go of it. Its old row keeps its own history under a retired name.
    const old = await supabaseAdmin.from('channel_connections').update({ external_id: `old:${found.id}:${a.id}` }).eq('id', found.id).eq('status', 'disconnected');
    if (old.error) throw new Error('connection retire failed');
  }
  const ins = await supabaseAdmin.from('channel_connections').insert(row);
  if (ins.error) return false;
  return true;
}

export async function connectAssets(o: { tenantId: string; token: string; secret: string; picks: { provider: string; id: string }[]; origin: string; pin?: string }) {
  const { appId, assets } = await findAssets(o.token, o.secret);
  const callback = `${o.origin}/api/webhooks/meta/${appId}`;
  const results: ConnectResult[] = [];
  for (const a of assets.filter((x) => o.picks.some((p) => p.provider === x.provider && p.id === x.id))) {
    const pub = { provider: a.provider, id: a.id, label: a.label };
    const found = await lookup(a);
    if (heldByOther(found, o.tenantId)) { results.push({ ...pub, state: 'taken' }); continue; }
    let pin: string | undefined;
    if (a.provider === 'cloud_api') {
      const kept = found?.tenant_id === o.tenantId ? storedKeys(found.credentials_enc)?.pin : undefined;
      // A random one only when Meta is about to be told it.
      pin = o.pin ?? kept ?? (needsRegister(a) ? String(randomInt(100_000, 1_000_000)) : undefined);
    }
    let state: ConnectResult['state'] = await subscribe(a, appId, o.secret, callback, pin).catch(() => 'failed' as const);
    // Nothing is saved unless Meta will really send us the messages, or one manual step is left.
    if ((state === 'on' || state === 'webhook') && !(await save(o.tenantId, a, appId, o.secret, pin, state === 'on' ? 'active' : 'pending'))) state = 'taken';
    results.push({ ...pub, state });
  }
  // Only shown when Meta refused the automatic setup.
  const manual = results.some((r) => r.state === 'webhook') ? { callback, verifyToken: metaVerifyToken(appId) } : null;
  return { results, manual };
}

/**
 * Merchant signup: ensures an auth user exists for the verified email, then creates
 * tenant + owner membership + trial subscription in ONE Postgres transaction via the
 * `create_tenant_for_user` RPC. Idempotent per user/email.
 * The tenant id is always produced by the database; it is never read from client input.
 */

export interface SignupClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>;
  auth: {
    admin: {
      createUser(args: { email: string; email_confirm: boolean }): PromiseLike<{
        data: { user: { id: string } | null };
        error: { message?: string; code?: string } | null;
      }>;
    };
  };
}

export interface SignupResult {
  userId: string;
  tenantId: string;
  created: boolean;
}

export function normalizeEmail(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const e = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254 ? e : null;
}

function fail(what: string, error: { message?: string; code?: string } | null): never {
  throw new Error(`signup ${what} failed${error?.code ? ` (${error.code})` : ''}`);
}

async function findOrCreateUserId(client: SignupClient, email: string): Promise<string> {
  const lookup = async () => {
    const { data, error } = await client.rpc('auth_user_id_by_email', { p_email: email });
    if (error) fail('user lookup', error);
    return typeof data === 'string' ? data : null;
  };

  const existing = await lookup();
  if (existing) return existing;

  const { data, error } = await client.auth.admin.createUser({ email, email_confirm: true });
  if (data?.user?.id) return data.user.id;
  // Lost a race with a concurrent signup for the same email: the user exists now.
  const raced = await lookup();
  if (raced) return raced;
  return fail('user create', error);
}

export async function signupMerchant(client: SignupClient, rawEmail: unknown, storeName?: string): Promise<SignupResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) throw new Error('signup invalid email');

  const userId = await findOrCreateUserId(client, email);
  // Invited staff join the shop that added them instead of getting an empty shop of their own.
  const joined = await client.rpc('join_invited_team', { p_user_id: userId, p_email: email });
  if (joined.error) fail('team join', joined.error);
  if (typeof joined.data === 'string') return { userId, tenantId: joined.data, created: false };

  const { data, error } = await client.rpc('create_tenant_for_user', {
    p_user_id: userId,
    p_name: storeName ?? '',
    p_email: email,
  });
  if (error) fail('tenant create', error);

  const row = (Array.isArray(data) ? data[0] : data) as { tenant_id?: string; created?: boolean } | null;
  if (!row?.tenant_id) fail('tenant create (no row)', null);
  return { userId, tenantId: row.tenant_id, created: !!row.created };
}

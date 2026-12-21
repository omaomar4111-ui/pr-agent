import { getTenantContext, type TenantContext } from '@/lib/auth/getTenantContext';
import { isSupabaseConfigured } from '@/lib/supabaseClient';

/**
 * Server-side tenant for dashboard routes. Returns null (caller answers 401) when there is no
 * authenticated session, the user has no tenant, or the app runs in the offline demo fallback.
 * The tenant NEVER comes from the request body or query.
 */
export async function requireTenant(): Promise<TenantContext | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const ctx = await getTenantContext();
    if (!ctx || ctx.userId === 'demo-user-id' || ctx.tenantId === 'demo-tenant-id') return null;
    return ctx;
  } catch {
    return null;
  }
}

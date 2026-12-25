import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabaseClient';

export interface TenantContext {
  userId: string;
  tenantId: string;
  role: 'owner' | 'admin' | 'agent' | 'reviewer' | 'viewer';
  email: string;
}

/**
 * Get the authenticated user's tenant context with multi-membership support.
 * Checks for:
 * 1. Active team_members record matching user.id.
 * 2. Optional active tenant cookie / header selection if user belongs to multiple tenants.
 * 3. Fallback to owned tenant if user is the direct creator.
 * Throws UNAUTHENTICATED or NO_TENANT if no valid active membership exists.
 */
export async function getTenantContext(preferredTenantId?: string): Promise<TenantContext> {
  const cookieStore = await cookies();
  const token = cookieStore.get('sb-access-token')?.value || 
                cookieStore.get('supabase-auth-token')?.value || 
                cookieStore.get('auth_token')?.value;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  let user = null;
  if (token) {
    const { data } = await supabase.auth.getUser(token);
    user = data?.user;
  }

  const configured = isSupabaseConfigured();
  if (configured && !user) throw new Error('UNAUTHENTICATED');

  // A selection only narrows the signed-in user's own tenants; it never grants access.
  const selectedTenantId = preferredTenantId || cookieStore.get('active_tenant_id')?.value;

  // Real Database Verification
  if (configured && user) {
    let query = supabaseAdmin
      .from('team_members')
      .select('tenant_id, role, status')
      .eq('user_id', user.id)
      .eq('status', 'active');

    if (selectedTenantId) {
      query = query.eq('tenant_id', selectedTenantId);
    }

    const { data: memberships, error: memberErr } = await query;

    if (!memberErr && memberships && memberships.length > 0) {
      // Without a choice, a person's own shop comes before one they were invited to.
      const activeMembership = memberships.find((m) => m.role === 'owner') ?? memberships[0];
      return {
        userId: user.id,
        tenantId: activeMembership.tenant_id,
        role: activeMembership.role,
        email: user.email || '',
      };
    }

    // Secondary check: Check if user is the root owner of a tenant
    let ownerQuery = supabaseAdmin
      .from('tenants')
      .select('id')
      .eq('owner_user_id', user.id);

    if (selectedTenantId) {
      ownerQuery = ownerQuery.eq('id', selectedTenantId);
    }

    const { data: ownedTenant } = await ownerQuery.maybeSingle();

    if (ownedTenant) {
      return {
        userId: user.id,
        tenantId: ownedTenant.id,
        role: 'owner',
        email: user.email || '',
      };
    }

    throw new Error('NO_TENANT');
  }

  // Demo context, reachable only when Supabase is not configured (local offline demo)
  return {
    userId: user?.id || 'demo-user-id',
    tenantId: selectedTenantId || 'demo-tenant-id',
    role: 'owner',
    email: user?.email || 'demo@brandstore.com',
  };
}

/**
 * Require a specific role level
 */
export function requireRole(ctx: TenantContext, ...allowed: TenantContext['role'][]) {
  if (!allowed.includes(ctx.role)) {
    throw new Error(`FORBIDDEN: requires ${allowed.join(' or ')}, got ${ctx.role}`);
  }
}

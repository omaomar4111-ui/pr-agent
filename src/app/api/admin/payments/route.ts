import { supabaseAdmin } from '@/lib/supabaseClient';
import { getSessionUser, isPlatformOwnerEmail } from '@/lib/admin/platformOwner';
import { createAdminPaymentsHandlers, type TenantRow } from '@/lib/admin/paymentsApi';

const handlers = createAdminPaymentsHandlers({
  getUser: getSessionUser,
  isOwner: (email) => isPlatformOwnerEmail(email),
  client: supabaseAdmin as unknown as Parameters<typeof createAdminPaymentsHandlers>[0]['client'],
  async listTenants(): Promise<TenantRow[]> {
    const { data: tenants, error } = await supabaseAdmin.from('tenants').select('id, name').order('created_at', { ascending: false }).limit(500);
    if (error) throw new Error('list_failed');
    const { data: subs, error: e2 } = await supabaseAdmin
      .from('subscriptions')
      .select('tenant_id, plan, status, credits_balance, current_period_end');
    if (e2) throw new Error('list_failed');
    const byTenant = new Map((subs ?? []).map((s) => [s.tenant_id as string, s]));
    return (tenants ?? []).map((t) => {
      const s = byTenant.get(t.id as string);
      return {
        id: t.id as string,
        name: t.name as string,
        plan: (s?.plan as string) ?? null,
        status: (s?.status as string) ?? null,
        credits_balance: (s?.credits_balance as number) ?? null,
        current_period_end: (s?.current_period_end as string) ?? null,
      };
    });
  },
});

export const GET = handlers.GET;
export const POST = handlers.POST;

import { supabaseAdmin } from '@/lib/supabaseClient';
import { getSessionUser, isPlatformOwnerEmail } from '@/lib/admin/platformOwner';
import { createAdminMetricsHandlers, type MetricsInput } from '@/lib/admin/metricsApi';

export const dynamic = 'force-dynamic';

const LIMIT = 50000;

const handlers = createAdminMetricsHandlers({
  getUser: getSessionUser,
  isOwner: (email) => isPlatformOwnerEmail(email),
  async load(since): Promise<MetricsInput> {
    // Service role is used only here, after the owner check in the handler.
    const [msgs, outbox, ledger, orders, errors] = await Promise.all([
      supabaseAdmin.from('messages').select('created_at, sender_type, conversations!inner(tenant_id)').eq('sender_type', 'customer').gte('created_at', since).limit(LIMIT),
      supabaseAdmin.from('outbox').select('status, updated_at').in('status', ['sent', 'dead']).gte('updated_at', since).limit(LIMIT),
      supabaseAdmin.from('credit_ledger').select('amount, created_at').lt('amount', 0).gte('created_at', since).limit(LIMIT),
      supabaseAdmin.from('orders').select('created_at').gte('created_at', since).limit(LIMIT),
      supabaseAdmin.from('app_errors').select('kind, created_at').gte('created_at', since).limit(LIMIT),
    ]);
    if (msgs.error || outbox.error || ledger.error || orders.error || errors.error) throw new Error('metrics_failed');
    return {
      messages: (msgs.data ?? []).map((m) => {
        const c = (m as unknown as { conversations: { tenant_id: string | null } | { tenant_id: string | null }[] | null }).conversations;
        const t = Array.isArray(c) ? c[0]?.tenant_id : c?.tenant_id;
        return { created_at: m.created_at as string, sender_type: m.sender_type as string, tenant_id: t ?? null };
      }),
      outbox: (outbox.data ?? []) as MetricsInput['outbox'],
      ledger: (ledger.data ?? []) as MetricsInput['ledger'],
      orders: (orders.data ?? []) as MetricsInput['orders'],
      errors: (errors.data ?? []) as MetricsInput['errors'],
    };
  },
});

export const GET = handlers.GET;

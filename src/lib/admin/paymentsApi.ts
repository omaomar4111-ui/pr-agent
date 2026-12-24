import { applyManualPayment, parseManualPayment, type GrantClient } from '@/lib/admin/manualPayment';
import { isPlatformOwnerEmail, type SessionUser } from '@/lib/admin/platformOwner';

export interface TenantRow {
  id: string;
  name: string;
  plan: string | null;
  status: string | null;
  credits_balance: number | null;
  current_period_end: string | null;
}

export interface AdminDeps {
  getUser: () => Promise<SessionUser | null>;
  isOwner: (email: string) => boolean;
  client: GrantClient;
  listTenants: () => Promise<TenantRow[]>;
}

/** 401 no session, 403 not platform owner, otherwise the user. */
async function guard(deps: AdminDeps): Promise<Response | SessionUser> {
  const user = await deps.getUser();
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 });
  if (!deps.isOwner(user.email)) return Response.json({ error: 'forbidden' }, { status: 403 });
  return user;
}

export function createAdminPaymentsHandlers(deps: AdminDeps) {
  return {
    async GET(): Promise<Response> {
      const g = await guard(deps);
      if (g instanceof Response) return g;
      try {
        return Response.json({ tenants: await deps.listTenants() });
      } catch {
        return Response.json({ error: 'server_error' }, { status: 500 });
      }
    },
    async POST(req: Request): Promise<Response> {
      const g = await guard(deps);
      if (g instanceof Response) return g;
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return Response.json({ error: 'invalid_json' }, { status: 400 });
      }
      const parsed = parseManualPayment(body);
      if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
      try {
        const r = await applyManualPayment(deps.client, parsed.value, g.userId);
        return Response.json(r);
      } catch {
        return Response.json({ error: 'server_error' }, { status: 500 });
      }
    },
  };
}

export { isPlatformOwnerEmail };

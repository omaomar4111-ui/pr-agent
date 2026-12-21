-- M2-T02: Row Level Security on every table in public + tenant-isolation policies.
-- Idempotent: safe to run more than once. Not applied by the agent (Ops tests it on the dev DB).
-- Server code uses the service role, which bypasses RLS, so it keeps working.
-- Client roles (anon / authenticated) only see rows of tenants they actively belong to
-- (team_members.status = 'active', matched on auth.uid()), or tenants.owner_user_id.
-- Older JWT-claim policies (tenant_isolation_*) are dropped: policies are OR-ed, and the old
-- FOR ALL ones would still allow client writes on billing/ledger tables.

-- Membership helper. SECURITY DEFINER reads team_members/tenants without RLS, so policies that
-- call it never recurse. search_path is pinned; execute is limited to signed-in users.
CREATE OR REPLACE FUNCTION public.is_tenant_member(p_tenant_id UUID, p_roles TEXT[] DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_tenant_id IS NOT NULL AND auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.tenant_id = p_tenant_id
        AND tm.user_id = auth.uid()
        AND tm.status = 'active'
        AND (p_roles IS NULL OR tm.role = ANY (p_roles))
    )
    OR EXISTS (
      SELECT 1 FROM public.tenants t
      WHERE t.id = p_tenant_id
        AND t.owner_user_id = auth.uid()
        AND (p_roles IS NULL OR 'owner' = ANY (p_roles))
    )
  );
$$;
REVOKE ALL ON FUNCTION public.is_tenant_member(UUID, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_tenant_member(UUID, TEXT[]) TO authenticated, service_role;

-- Tenant of a conversation (messages have no tenant_id). Same safety properties as above.
CREATE OR REPLACE FUNCTION public.conversation_tenant_id(p_conversation_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.tenant_id FROM public.conversations c WHERE c.id = p_conversation_id;
$$;
REVOKE ALL ON FUNCTION public.conversation_tenant_id(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conversation_tenant_id(UUID) TO authenticated, service_role;

-- tenants: members read; owner/admin update; create/delete are service-role only
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_tenants ON public.tenants;
DROP POLICY IF EXISTS tenants_select ON public.tenants;
CREATE POLICY tenants_select ON public.tenants FOR SELECT TO authenticated
  USING (public.is_tenant_member(id));
DROP POLICY IF EXISTS tenants_update ON public.tenants;
CREATE POLICY tenants_update ON public.tenants FOR UPDATE TO authenticated
  USING (public.is_tenant_member(id, ARRAY['owner','admin']))
  WITH CHECK (public.is_tenant_member(id, ARRAY['owner','admin']));

-- team_members: members read; owner/admin manage, only an owner can touch owner rows
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_team_members ON public.team_members;
DROP POLICY IF EXISTS team_members_select ON public.team_members;
CREATE POLICY team_members_select ON public.team_members FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id) OR user_id = auth.uid());
DROP POLICY IF EXISTS team_members_insert ON public.team_members;
CREATE POLICY team_members_insert ON public.team_members FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner'])
    OR (public.is_tenant_member(tenant_id, ARRAY['admin']) AND role <> 'owner'));
DROP POLICY IF EXISTS team_members_update ON public.team_members;
CREATE POLICY team_members_update ON public.team_members FOR UPDATE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner'])
    OR (public.is_tenant_member(tenant_id, ARRAY['admin']) AND role <> 'owner'))
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner'])
    OR (public.is_tenant_member(tenant_id, ARRAY['admin']) AND role <> 'owner'));
DROP POLICY IF EXISTS team_members_delete ON public.team_members;
CREATE POLICY team_members_delete ON public.team_members FOR DELETE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner'])
    OR (public.is_tenant_member(tenant_id, ARRAY['admin']) AND role <> 'owner'));

-- customers: tenant data, full CRUD by role
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_customers ON public.customers;
DROP POLICY IF EXISTS customers_select ON public.customers;
CREATE POLICY customers_select ON public.customers FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));
DROP POLICY IF EXISTS customers_insert ON public.customers;
CREATE POLICY customers_insert ON public.customers FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS customers_update ON public.customers;
CREATE POLICY customers_update ON public.customers FOR UPDATE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']))
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS customers_delete ON public.customers;
CREATE POLICY customers_delete ON public.customers FOR DELETE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));

-- conversations: tenant data, full CRUD by role
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_conversations ON public.conversations;
DROP POLICY IF EXISTS conversations_select ON public.conversations;
CREATE POLICY conversations_select ON public.conversations FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));
DROP POLICY IF EXISTS conversations_insert ON public.conversations;
CREATE POLICY conversations_insert ON public.conversations FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS conversations_update ON public.conversations;
CREATE POLICY conversations_update ON public.conversations FOR UPDATE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']))
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS conversations_delete ON public.conversations;
CREATE POLICY conversations_delete ON public.conversations FOR DELETE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));

-- orders: tenant data, full CRUD by role
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_orders ON public.orders;
DROP POLICY IF EXISTS orders_select ON public.orders;
CREATE POLICY orders_select ON public.orders FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));
DROP POLICY IF EXISTS orders_insert ON public.orders;
CREATE POLICY orders_insert ON public.orders FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS orders_update ON public.orders;
CREATE POLICY orders_update ON public.orders FOR UPDATE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']))
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS orders_delete ON public.orders;
CREATE POLICY orders_delete ON public.orders FOR DELETE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));

-- order_items: tenant data, full CRUD by role
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_order_items ON public.order_items;
DROP POLICY IF EXISTS order_items_select ON public.order_items;
CREATE POLICY order_items_select ON public.order_items FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));
DROP POLICY IF EXISTS order_items_insert ON public.order_items;
CREATE POLICY order_items_insert ON public.order_items FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS order_items_update ON public.order_items;
CREATE POLICY order_items_update ON public.order_items FOR UPDATE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']))
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS order_items_delete ON public.order_items;
CREATE POLICY order_items_delete ON public.order_items FOR DELETE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));

-- products: tenant data, full CRUD by role
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_products ON public.products;
DROP POLICY IF EXISTS products_select ON public.products;
CREATE POLICY products_select ON public.products FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));
DROP POLICY IF EXISTS products_insert ON public.products;
CREATE POLICY products_insert ON public.products FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS products_update ON public.products;
CREATE POLICY products_update ON public.products FOR UPDATE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']))
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS products_delete ON public.products;
CREATE POLICY products_delete ON public.products FOR DELETE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));

-- tenant_settings: tenant data, full CRUD by role
ALTER TABLE public.tenant_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_tenant_settings ON public.tenant_settings;
DROP POLICY IF EXISTS tenant_settings_select ON public.tenant_settings;
CREATE POLICY tenant_settings_select ON public.tenant_settings FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));
DROP POLICY IF EXISTS tenant_settings_insert ON public.tenant_settings;
CREATE POLICY tenant_settings_insert ON public.tenant_settings FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS tenant_settings_update ON public.tenant_settings;
CREATE POLICY tenant_settings_update ON public.tenant_settings FOR UPDATE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']))
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS tenant_settings_delete ON public.tenant_settings;
CREATE POLICY tenant_settings_delete ON public.tenant_settings FOR DELETE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));

-- messages: tenant resolved through the conversation
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_messages ON public.messages;
DROP POLICY IF EXISTS messages_select ON public.messages;
CREATE POLICY messages_select ON public.messages FOR SELECT TO authenticated
  USING (public.is_tenant_member(public.conversation_tenant_id(conversation_id)));
DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(public.conversation_tenant_id(conversation_id), ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS messages_update ON public.messages;
CREATE POLICY messages_update ON public.messages FOR UPDATE TO authenticated
  USING (public.is_tenant_member(public.conversation_tenant_id(conversation_id), ARRAY['owner','admin','agent']))
  WITH CHECK (public.is_tenant_member(public.conversation_tenant_id(conversation_id), ARRAY['owner','admin','agent']));
DROP POLICY IF EXISTS messages_delete ON public.messages;
CREATE POLICY messages_delete ON public.messages FOR DELETE TO authenticated
  USING (public.is_tenant_member(public.conversation_tenant_id(conversation_id), ARRAY['owner','admin']));

-- payments: members read; owner/admin write
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_payments ON public.payments;
DROP POLICY IF EXISTS payments_select ON public.payments;
CREATE POLICY payments_select ON public.payments FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));
DROP POLICY IF EXISTS payments_insert ON public.payments;
CREATE POLICY payments_insert ON public.payments FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));
DROP POLICY IF EXISTS payments_update ON public.payments;
CREATE POLICY payments_update ON public.payments FOR UPDATE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin']))
  WITH CHECK (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));
DROP POLICY IF EXISTS payments_delete ON public.payments;
CREATE POLICY payments_delete ON public.payments FOR DELETE TO authenticated
  USING (public.is_tenant_member(tenant_id, ARRAY['owner','admin']));

-- credit_ledger: members read only; writes are service role / SQL functions
ALTER TABLE public.credit_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_credit_ledger ON public.credit_ledger;
DROP POLICY IF EXISTS credit_ledger_select ON public.credit_ledger;
CREATE POLICY credit_ledger_select ON public.credit_ledger FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));

-- credit_reservations: members read only; writes are service role / SQL functions
ALTER TABLE public.credit_reservations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_credit_reservations ON public.credit_reservations;
DROP POLICY IF EXISTS credit_reservations_select ON public.credit_reservations;
CREATE POLICY credit_reservations_select ON public.credit_reservations FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));

-- active_contacts: members read only; writes are service role / SQL functions
ALTER TABLE public.active_contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_active_contacts ON public.active_contacts;
DROP POLICY IF EXISTS active_contacts_select ON public.active_contacts;
CREATE POLICY active_contacts_select ON public.active_contacts FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));

-- active_contacts_meter: members read only; writes are service role / SQL functions
ALTER TABLE public.active_contacts_meter ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_active_contacts_meter ON public.active_contacts_meter;
DROP POLICY IF EXISTS active_contacts_meter_select ON public.active_contacts_meter;
CREATE POLICY active_contacts_meter_select ON public.active_contacts_meter FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));

-- usage_counters: members read only; writes are service role / SQL functions
ALTER TABLE public.usage_counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_usage_counters ON public.usage_counters;
DROP POLICY IF EXISTS usage_counters_select ON public.usage_counters;
CREATE POLICY usage_counters_select ON public.usage_counters FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));

-- subscriptions: members read only; writes are service role / SQL functions
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_subscriptions ON public.subscriptions;
DROP POLICY IF EXISTS subscriptions_select ON public.subscriptions;
CREATE POLICY subscriptions_select ON public.subscriptions FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));

-- tenant_subscriptions: members read only; writes are service role / SQL functions
ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_tenant_subscriptions ON public.tenant_subscriptions;
DROP POLICY IF EXISTS tenant_subscriptions_select ON public.tenant_subscriptions;
CREATE POLICY tenant_subscriptions_select ON public.tenant_subscriptions FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));

-- outbox: members read only; writes are service role / SQL functions
ALTER TABLE public.outbox ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_outbox ON public.outbox;
DROP POLICY IF EXISTS outbox_select ON public.outbox;
CREATE POLICY outbox_select ON public.outbox FOR SELECT TO authenticated
  USING (public.is_tenant_member(tenant_id));

-- channel_connections: holds encrypted credentials. RLS on, NO policies, and no table grants for
-- client roles: service role only.
ALTER TABLE public.channel_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_channel_connections ON public.channel_connections;
REVOKE ALL ON public.channel_connections FROM anon, authenticated;

-- audit_logs: no tenant column; keep the existing deny-all policy for client roles.
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny all public access to audit_logs" ON public.audit_logs;
CREATE POLICY "Deny all public access to audit_logs" ON public.audit_logs
  FOR ALL TO anon, authenticated USING (false);

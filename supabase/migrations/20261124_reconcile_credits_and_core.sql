-- Credits source of truth: public.subscriptions.credits_balance, mutated only via
-- reserve_credits / commit_credits / release_credits (atomic RPCs).
-- tenant_subscriptions becomes a compatibility view over subscriptions so legacy
-- TS code (current_credits_balance) reads/writes the same balance.

DROP TABLE IF EXISTS tenant_subscriptions;

CREATE OR REPLACE VIEW tenant_subscriptions
WITH (security_invoker = true) AS
SELECT
  id,
  tenant_id,
  plan AS plan_tier,
  CASE WHEN status = 'trial' THEN 'trialing' WHEN status = 'cancelled' THEN 'canceled' ELSE status END AS status,
  max_active_contacts AS active_contacts_limit,
  monthly_credit_allowance AS monthly_ai_credits_limit,
  credits_balance AS current_credits_balance,
  trial_ends_at,
  current_period_start,
  current_period_end,
  created_at,
  updated_at
FROM subscriptions;

-- Ledger: support both the RPC shape (action, reference_id) and the TS shape (activity_type, idempotency_key).
ALTER TABLE credit_ledger DROP CONSTRAINT IF EXISTS credit_ledger_action_check;
ALTER TABLE credit_ledger ALTER COLUMN action DROP NOT NULL;
ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS activity_type TEXT;
ALTER TABLE credit_ledger ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_ledger_idempotency ON credit_ledger(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Missing core tables
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  category TEXT,
  sizes JSONB DEFAULT '[]'::jsonb,
  colors JSONB DEFAULT '[]'::jsonb,
  description TEXT,
  in_stock BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_tenant ON products(tenant_id);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  unit_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE active_contacts_meter ENABLE ROW LEVEL SECURITY;

-- Tenant isolation (service role bypasses RLS)
DROP POLICY IF EXISTS tenant_isolation_products ON products;
CREATE POLICY tenant_isolation_products ON products FOR ALL USING (tenant_id = get_current_tenant_id());
DROP POLICY IF EXISTS tenant_isolation_order_items ON order_items;
CREATE POLICY tenant_isolation_order_items ON order_items FOR ALL USING (tenant_id = get_current_tenant_id());
DROP POLICY IF EXISTS tenant_isolation_credit_reservations ON credit_reservations;
CREATE POLICY tenant_isolation_credit_reservations ON credit_reservations FOR ALL USING (tenant_id = get_current_tenant_id());
DROP POLICY IF EXISTS tenant_isolation_active_contacts_meter ON active_contacts_meter;
CREATE POLICY tenant_isolation_active_contacts_meter ON active_contacts_meter FOR ALL USING (tenant_id = get_current_tenant_id());

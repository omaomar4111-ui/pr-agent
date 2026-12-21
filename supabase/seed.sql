-- Demo seed: fake data only.
INSERT INTO tenants (id, name, slug)
VALUES ('00000000-0000-0000-0000-000000000001', 'Demo Store', 'demo-store')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO subscriptions (tenant_id, plan, status, credits_balance, monthly_credit_allowance, max_active_contacts, max_agents, price_egp, current_period_end)
VALUES ('00000000-0000-0000-0000-000000000001', 'trial', 'trial', 500, 500, 100, 1, 0, NOW() + INTERVAL '3 days')
ON CONFLICT (tenant_id) DO NOTHING;

INSERT INTO team_members (tenant_id, email, role, status)
VALUES ('00000000-0000-0000-0000-000000000001', 'owner@demo.example', 'owner', 'active')
ON CONFLICT (tenant_id, email) DO NOTHING;

INSERT INTO products (id, tenant_id, name, price, category)
VALUES ('demo-prod-1', '00000000-0000-0000-0000-000000000001', 'Demo Hoodie', 650, 'apparel')
ON CONFLICT (id) DO NOTHING;

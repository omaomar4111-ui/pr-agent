-- M1-T12: receipt references are unique per tenant (never global), orders get the columns the routes use.
-- Idempotent. File only: not applied to any project.

-- 1. Drop any global UNIQUE(reference_number) left by an older migration.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = rel.relnamespace
    WHERE ns.nspname = 'public' AND rel.relname = 'payments' AND con.contype = 'u'
      AND (SELECT array_agg(att.attname::text) FROM unnest(con.conkey) k
           JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = k) IN (ARRAY['reference_number'], ARRAY['transaction_reference'])
  LOOP
    EXECUTE format('ALTER TABLE public.payments DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

-- 2. Tenant-scoped uniqueness on the reference column (transaction_reference is the live column).
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_tenant_reference
  ON public.payments (tenant_id, transaction_reference);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'reference_number') THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_tenant_reference_number ON public.payments (tenant_id, reference_number)';
  END IF;
END $$;

-- 3. Payment review state.
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending';
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('pending', 'verified', 'needs_review', 'rejected', 'fraud_flagged'));

-- 4. Order columns used by the orders routes, and the extra statuses.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS order_number TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS product TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS size TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS color TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS quantity INT DEFAULT 1;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_reference TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS raw_ai_extraction JSONB;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('new', 'pending', 'pending_payment', 'needs_review', 'confirmed', 'verified', 'dispatched', 'delivered', 'cancelled'));

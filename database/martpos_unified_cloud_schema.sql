-- ==============================================================================
-- MARTPOS UNIFIED CLOUD SCHEMA (Supabase PostgreSQL)
-- Run this in Supabase Dashboard -> SQL Editor
-- Supports: Desktop <-> Web Sync, Multi-Counter POS, Master Admin Panel
-- ==============================================================================

-- 1. Organizations (Each Mart / Store Account)
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  owner_email TEXT,
  contact_phone TEXT,
  city TEXT,
  address TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'SUSPENDED'
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Subscriptions (SaaS Plans & Counter Limits)
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  system_slug TEXT NOT NULL DEFAULT 'mart_pos',
  plan TEXT NOT NULL DEFAULT 'trial',          -- 'trial', 'starter', 'pro', 'enterprise'
  status TEXT NOT NULL DEFAULT 'active',        -- 'active', 'expired', 'cancelled'
  trial_ends_at TIMESTAMPTZ DEFAULT (now() + interval '3 days'),
  current_period_end TIMESTAMPTZ,
  max_counters INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Counters (Multiple POS Terminals per Mart)
CREATE TABLE IF NOT EXISTS public.counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  counter_code TEXT NOT NULL,                  -- e.g. 'counter-1', 'counter-2'
  counter_name TEXT NOT NULL,                  -- e.g. 'Counter 1 - Main Exit'
  device_fingerprint TEXT,
  counter_type TEXT DEFAULT 'desktop',         -- 'desktop' | 'web'
  is_active BOOLEAN DEFAULT true,
  last_heartbeat TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(org_id, counter_code)
);

-- 4. Cloud Products Catalog
CREATE TABLE IF NOT EXISTS public.cloud_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  local_id INT,
  name TEXT NOT NULL,
  sku TEXT,
  barcode TEXT NOT NULL,
  category TEXT DEFAULT 'General',
  cost_price_minor BIGINT NOT NULL DEFAULT 0,
  selling_price_minor BIGINT NOT NULL DEFAULT 0,
  stock_quantity INT NOT NULL DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(org_id, barcode)
);

-- 5. Cloud Sales Invoices
CREATE TABLE IF NOT EXISTS public.cloud_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  counter_code TEXT DEFAULT 'counter-1',
  invoice_number TEXT NOT NULL,
  subtotal_minor BIGINT NOT NULL DEFAULT 0,
  tax_minor BIGINT NOT NULL DEFAULT 0,
  discount_minor BIGINT NOT NULL DEFAULT 0,
  grand_total_minor BIGINT NOT NULL DEFAULT 0,
  tender_type TEXT NOT NULL DEFAULT 'CASH',
  tendered_minor BIGINT NOT NULL DEFAULT 0,
  change_minor BIGINT NOT NULL DEFAULT 0,
  customer_name TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(org_id, invoice_number)
);

-- 6. Cloud Customers (Khata / Credit Ledger)
CREATE TABLE IF NOT EXISTS public.cloud_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  balance_minor BIGINT NOT NULL DEFAULT 0,
  credit_limit_minor BIGINT NOT NULL DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Cloud Cash Register Sessions
CREATE TABLE IF NOT EXISTS public.cloud_cash_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  counter_code TEXT NOT NULL DEFAULT 'counter-1',
  opened_by TEXT,
  opening_balance_minor BIGINT NOT NULL DEFAULT 0,
  closing_balance_minor BIGINT,
  status TEXT NOT NULL DEFAULT 'OPEN', -- 'OPEN', 'CLOSED'
  opened_at TIMESTAMPTZ DEFAULT now(),
  closed_at TIMESTAMPTZ
);

-- 8. Offline-First Sync Log (Delta Sync between Desktop SQLite & Cloud)
CREATE TABLE IF NOT EXISTS public.sync_log (
  id BIGSERIAL PRIMARY KEY,
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  counter_code TEXT,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  action TEXT NOT NULL, -- 'UPSERT' | 'DELETE'
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Ensure columns exist if tables were created by an earlier schema version
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS owner_email TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE public.counters
  ADD COLUMN IF NOT EXISTS counter_code TEXT;

ALTER TABLE public.cloud_products
  ADD COLUMN IF NOT EXISTS local_id INT,
  ADD COLUMN IF NOT EXISTS sku TEXT;

ALTER TABLE public.cloud_sales
  ADD COLUMN IF NOT EXISTS counter_code TEXT DEFAULT 'counter-1',
  ADD COLUMN IF NOT EXISTS tendered_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS change_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Indexes for fast multi-tenant queries
CREATE INDEX IF NOT EXISTS idx_cloud_products_org_barcode ON public.cloud_products(org_id, barcode);
CREATE INDEX IF NOT EXISTS idx_cloud_sales_org_created ON public.cloud_sales(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_counters_org ON public.counters(org_id);
CREATE INDEX IF NOT EXISTS idx_sync_log_org_id ON public.sync_log(org_id, id);

-- Row Level Security (RLS)
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_cash_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_log ENABLE ROW LEVEL SECURITY;

-- Policies (Authenticated org owners can access their own org data)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'organizations' AND policyname = 'Users access own org') THEN
    CREATE POLICY "Users access own org" ON public.organizations FOR ALL USING (auth.uid() = owner_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'subscriptions' AND policyname = 'Users access own sub') THEN
    CREATE POLICY "Users access own sub" ON public.subscriptions FOR ALL USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'counters' AND policyname = 'Users access own counters') THEN
    CREATE POLICY "Users access own counters" ON public.counters FOR ALL USING (org_id IN (SELECT id FROM public.organizations WHERE owner_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cloud_products' AND policyname = 'Users access own products') THEN
    CREATE POLICY "Users access own products" ON public.cloud_products FOR ALL USING (org_id IN (SELECT id FROM public.organizations WHERE owner_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cloud_sales' AND policyname = 'Users access own sales') THEN
    CREATE POLICY "Users access own sales" ON public.cloud_sales FOR ALL USING (org_id IN (SELECT id FROM public.organizations WHERE owner_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cloud_customers' AND policyname = 'Users access own customers') THEN
    CREATE POLICY "Users access own customers" ON public.cloud_customers FOR ALL USING (org_id IN (SELECT id FROM public.organizations WHERE owner_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cloud_cash_sessions' AND policyname = 'Users access own cash_sessions') THEN
    CREATE POLICY "Users access own cash_sessions" ON public.cloud_cash_sessions FOR ALL USING (org_id IN (SELECT id FROM public.organizations WHERE owner_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'sync_log' AND policyname = 'Users access own sync_log') THEN
    CREATE POLICY "Users access own sync_log" ON public.sync_log FOR ALL USING (org_id IN (SELECT id FROM public.organizations WHERE owner_id = auth.uid()));
  END IF;
END $$;

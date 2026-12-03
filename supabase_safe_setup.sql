-- ============================================================
-- CurtainFlow CRM – SAFE FULL SETUP SCRIPT
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor → New Query)
-- It is IDEMPOTENT: safe to run even if some tables already exist.
-- ============================================================

-- ─── STEP 1: ENUM ───────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin','manager','sales','measurer','production','installer','accounts');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── STEP 2: CORE TABLES (IF NOT EXISTS) ────────────────────

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text,
  phone text,
  job_title text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- ─── STEP 3: HELPER FUNCTIONS ───────────────────────────────

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid, _roles public.app_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = _user_id AND ur.role = ANY(_roles) AND p.is_active
  )
$$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = _user_id AND p.is_active
  )
$$;

-- ─── STEP 4: RLS POLICIES (profiles, user_roles) ────────────
DO $$ BEGIN
  CREATE POLICY "Staff or self can view profiles" ON public.profiles FOR SELECT TO authenticated
    USING (id = auth.uid() OR public.is_staff(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Self or admin can update profiles" ON public.profiles FOR UPDATE TO authenticated
    USING (id = auth.uid() OR public.has_role(auth.uid(),'admin'))
    WITH CHECK (id = auth.uid() OR public.has_role(auth.uid(),'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin can delete profiles" ON public.profiles FOR DELETE TO authenticated
    USING (public.has_role(auth.uid(),'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Staff or self can view roles" ON public.user_roles FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_staff(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin can add roles" ON public.user_roles FOR INSERT TO authenticated
    WITH CHECK (public.has_role(auth.uid(),'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin can update roles" ON public.user_roles FOR UPDATE TO authenticated
    USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Admin can remove roles" ON public.user_roles FOR DELETE TO authenticated
    USING (public.has_role(auth.uid(),'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── STEP 5: NEW USER TRIGGER ───────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email,'@',1)), NEW.email)
  ON CONFLICT (id) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
  END IF;
  RETURN NEW;
END $$;

DO $$ BEGIN
  CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── STEP 6: SEQUENCES ──────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS public.customer_seq START 1001;
CREATE SEQUENCE IF NOT EXISTS public.enquiry_seq START 2001;
CREATE SEQUENCE IF NOT EXISTS public.quote_seq START 3001;
CREATE SEQUENCE IF NOT EXISTS public.order_seq START 4001;
CREATE SEQUENCE IF NOT EXISTS public.invoice_seq START 5001;
CREATE SEQUENCE IF NOT EXISTS public.po_seq START 1001;
GRANT USAGE, SELECT ON SEQUENCE public.customer_seq, public.enquiry_seq, public.quote_seq, public.order_seq, public.invoice_seq, public.po_seq TO authenticated, service_role;

-- ─── STEP 7: BUSINESS TABLES ────────────────────────────────

CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code text NOT NULL UNIQUE DEFAULT ('CUS-' || nextval('public.customer_seq')),
  full_name text NOT NULL,
  email text,
  phone text,
  address text,
  suburb text,
  state text,
  postcode text,
  customer_type text NOT NULL DEFAULT 'residential',
  notes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT ALL ON public.customers TO service_role;

CREATE TABLE IF NOT EXISTS public.enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_number text NOT NULL UNIQUE DEFAULT ('ENQ-' || nextval('public.enquiry_seq')),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'website',
  product_interest text,
  status text NOT NULL DEFAULT 'new',
  priority text NOT NULL DEFAULT 'medium',
  follow_up_date date,
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.enquiries TO authenticated;
GRANT ALL ON public.enquiries TO service_role;

CREATE TABLE IF NOT EXISTS public.measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  enquiry_id uuid REFERENCES public.enquiries(id) ON DELETE SET NULL,
  room text NOT NULL,
  window_name text,
  width_mm integer NOT NULL CHECK (width_mm > 0),
  drop_mm integer NOT NULL CHECK (drop_mm > 0),
  mount_type text NOT NULL DEFAULT 'inside',
  control_side text NOT NULL DEFAULT 'left',
  scheduled_date date,
  status text NOT NULL DEFAULT 'scheduled',
  measured_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.measurements TO authenticated;
GRANT ALL ON public.measurements TO service_role;

CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  contact_person text,
  email text,
  phone text,
  address text,
  lead_time_days integer NOT NULL DEFAULT 14,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sku text UNIQUE,
  category text NOT NULL DEFAULT 'fabric',
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  color text,
  pricing_method text NOT NULL DEFAULT 'sqm',
  unit_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  stock_qty numeric(12,2) NOT NULL DEFAULT 0,
  reorder_level numeric(12,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;

CREATE TABLE IF NOT EXISTS public.quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number text NOT NULL UNIQUE DEFAULT ('QT-' || nextval('public.quote_seq')),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  enquiry_id uuid REFERENCES public.enquiries(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft',
  issue_date date NOT NULL DEFAULT current_date,
  valid_until date NOT NULL DEFAULT (current_date + 30),
  discount_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  tax_percent numeric(5,2) NOT NULL DEFAULT 10 CHECK (tax_percent >= 0),
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  discount_amount numeric(12,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  public_token uuid NOT NULL DEFAULT gen_random_uuid(),
  approved_at timestamptz,
  approved_name text,
  signature text,
  customer_response_note text,
  revision integer NOT NULL DEFAULT 1,
  parent_quote_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotations TO authenticated;
GRANT ALL ON public.quotations TO service_role;
CREATE UNIQUE INDEX IF NOT EXISTS quotations_public_token_key ON public.quotations(public_token);

CREATE TABLE IF NOT EXISTS public.quotation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id uuid NOT NULL REFERENCES public.quotations(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  description text NOT NULL,
  room text,
  pricing_method text NOT NULL DEFAULT 'sqm',
  width_mm integer NOT NULL DEFAULT 0,
  drop_mm integer NOT NULL DEFAULT 0,
  fullness numeric(4,2) NOT NULL DEFAULT 1,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  line_total numeric(12,2) NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotation_items TO authenticated;
GRANT ALL ON public.quotation_items TO service_role;

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE DEFAULT ('ORD-' || nextval('public.order_seq')),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  quotation_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'confirmed',
  order_date date NOT NULL DEFAULT current_date,
  expected_date date,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status text NOT NULL,
  changed_by uuid,
  changed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.order_status_history TO authenticated;
GRANT ALL ON public.order_status_history TO service_role;

CREATE TABLE IF NOT EXISTS public.production_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  title text NOT NULL,
  stage text NOT NULL DEFAULT 'fabric_ordered',
  priority text NOT NULL DEFAULT 'medium',
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  start_date date,
  due_date date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.production_jobs TO authenticated;
GRANT ALL ON public.production_jobs TO service_role;

CREATE TABLE IF NOT EXISTS public.installations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  scheduled_date date NOT NULL,
  time_slot text NOT NULL DEFAULT 'morning',
  installer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'scheduled',
  address text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.installations TO authenticated;
GRANT ALL ON public.installations TO service_role;

CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE DEFAULT ('INV-' || nextval('public.invoice_seq')),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  issue_date date NOT NULL DEFAULT current_date,
  due_date date NOT NULL DEFAULT (current_date + 14),
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  amount_paid numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'unpaid',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL DEFAULT 'bank_transfer',
  paid_on date NOT NULL DEFAULT current_date,
  reference text,
  notes text,
  kind text NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment','refund')),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text,
  type text NOT NULL DEFAULT 'info',
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Staff view own or team notifications" ON public.notifications FOR SELECT TO authenticated
    USING (public.is_staff(auth.uid()) AND (user_id IS NULL OR user_id = auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff create notifications" ON public.notifications FOR INSERT TO authenticated
    WITH CHECK (public.is_staff(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff update visible notifications" ON public.notifications FOR UPDATE TO authenticated
    USING (public.is_staff(auth.uid()) AND (user_id IS NULL OR user_id = auth.uid()))
    WITH CHECK (public.is_staff(auth.uid()) AND (user_id IS NULL OR user_id = auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Staff delete visible notifications" ON public.notifications FOR DELETE TO authenticated
    USING (public.is_staff(auth.uid()) AND (user_id IS NULL OR user_id = auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.company_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name text NOT NULL DEFAULT 'CurtainFlow Interiors',
  abn text,
  email text,
  phone text,
  address text,
  website text,
  currency text NOT NULL DEFAULT 'INR',
  tax_label text NOT NULL DEFAULT 'GST',
  tax_rate numeric(5,2) NOT NULL DEFAULT 18,
  quote_validity_days integer NOT NULL DEFAULT 30,
  invoice_due_days integer NOT NULL DEFAULT 14,
  bank_details text,
  quote_terms text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.company_settings TO authenticated;
GRANT ALL ON public.company_settings TO service_role;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY "Staff view settings" ON public.company_settings FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Admin update settings" ON public.company_settings FOR UPDATE TO authenticated
    USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── STEP 8: ADDITIONAL TABLES (0003 migration) ─────────────

CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  due_date date,
  priority text NOT NULL DEFAULT 'medium',
  status text NOT NULL DEFAULT 'todo',
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by uuid DEFAULT auth.uid(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO authenticated;
GRANT ALL ON public.tasks TO service_role;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN CREATE POLICY "Staff can view" ON public.tasks FOR SELECT TO authenticated USING (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "Staff can create" ON public.tasks FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "Staff can edit" ON public.tasks FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "Admins and managers can delete" ON public.tasks FOR DELETE TO authenticated USING (public.has_any_role(auth.uid(), '{admin,manager}'::public.app_role[])); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number text NOT NULL UNIQUE DEFAULT ('PO-' || nextval('public.po_seq')),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft',
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  expected_date date,
  received_date date,
  total numeric(12,2) NOT NULL DEFAULT 0,
  amount_paid numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  notes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  description text NOT NULL,
  quantity numeric(12,2) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  line_total numeric(12,2) NOT NULL DEFAULT 0,
  received_qty numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_orders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_order_items TO authenticated;
GRANT ALL ON public.purchase_orders TO service_role;
GRANT ALL ON public.purchase_order_items TO service_role;
GRANT USAGE ON SEQUENCE public.po_seq TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Site',
  address text NOT NULL,
  suburb text,
  state text,
  postcode text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_addresses TO authenticated;
GRANT ALL ON public.customer_addresses TO service_role;

CREATE TABLE IF NOT EXISTS public.customer_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'note',
  body text NOT NULL,
  created_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_notes TO authenticated;
GRANT ALL ON public.customer_notes TO service_role;

CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE CASCADE,
  measurement_id uuid REFERENCES public.measurements(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;
GRANT ALL ON public.documents TO service_role;

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  movement_type text NOT NULL CHECK (movement_type IN ('in','out','adjust')),
  quantity numeric(12,2) NOT NULL CHECK (quantity <> 0),
  reference text,
  purchase_order_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  notes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.stock_movements TO authenticated;
GRANT ALL ON public.stock_movements TO service_role;

CREATE TABLE IF NOT EXISTS public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity text NOT NULL,
  entity_id uuid,
  action text NOT NULL,
  summary text,
  actor uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.activity_log TO authenticated;
GRANT ALL ON public.activity_log TO service_role;
ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN CREATE POLICY "Staff can view" ON public.activity_log FOR SELECT TO authenticated USING (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── STEP 9: RLS POLICIES FOR BUSINESS TABLES ───────────────
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('customers', '{admin,manager,sales}'),
    ('enquiries', '{admin,manager,sales}'),
    ('measurements', '{admin,manager,sales,measurer}'),
    ('suppliers', '{admin,manager,production}'),
    ('products', '{admin,manager,production}'),
    ('quotations', '{admin,manager,sales}'),
    ('quotation_items', '{admin,manager,sales}'),
    ('orders', '{admin,manager,sales,production,installer}'),
    ('production_jobs', '{admin,manager,production}'),
    ('installations', '{admin,manager,sales,installer}'),
    ('invoices', '{admin,manager,accounts}'),
    ('payments', '{admin,manager,accounts}'),
    ('purchase_orders', '{admin,manager,production,accounts}'),
    ('purchase_order_items', '{admin,manager,production,accounts}'),
    ('customer_addresses', '{admin,manager,sales}'),
    ('documents', '{admin,manager,sales,measurer,production,installer,accounts}')
  ) AS t(tbl, roles) LOOP
    BEGIN EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tbl); EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN EXECUTE format('CREATE POLICY "Staff can view" ON public.%I FOR SELECT TO authenticated USING (public.is_staff(auth.uid()))', r.tbl); EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN EXECUTE format('CREATE POLICY "Permitted roles can create" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_any_role(auth.uid(), %L::public.app_role[]))', r.tbl, r.roles); EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN EXECUTE format('CREATE POLICY "Permitted roles can edit" ON public.%I FOR UPDATE TO authenticated USING (public.has_any_role(auth.uid(), %L::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), %L::public.app_role[]))', r.tbl, r.roles, r.roles); EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN EXECUTE format('CREATE POLICY "Admins and managers can delete" ON public.%I FOR DELETE TO authenticated USING (public.has_any_role(auth.uid(), ''{admin,manager}''::public.app_role[]))', r.tbl); EXCEPTION WHEN duplicate_object THEN NULL; END;
  END LOOP;
END $$;

-- customer_notes specific policies
ALTER TABLE public.customer_notes ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN CREATE POLICY "Staff can view" ON public.customer_notes FOR SELECT TO authenticated USING (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "Staff can add notes" ON public.customer_notes FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "Author or manager can edit" ON public.customer_notes FOR UPDATE TO authenticated USING (created_by = auth.uid() OR public.has_any_role(auth.uid(), '{admin,manager}'::public.app_role[])) WITH CHECK (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "Author or manager can delete" ON public.customer_notes FOR DELETE TO authenticated USING (created_by = auth.uid() OR public.has_any_role(auth.uid(), '{admin,manager}'::public.app_role[])); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- stock_movements
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN CREATE POLICY "Staff can view" ON public.stock_movements FOR SELECT TO authenticated USING (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "Stock roles can record" ON public.stock_movements FOR INSERT TO authenticated WITH CHECK (public.has_any_role(auth.uid(), '{admin,manager,production}'::public.app_role[])); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN CREATE POLICY "Staff can view history" ON public.order_status_history FOR SELECT TO authenticated USING (public.is_staff(auth.uid())); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── STEP 10: INDEXES ───────────────────────────────────────
CREATE INDEX IF NOT EXISTS enquiries_customer_id_idx ON public.enquiries(customer_id);
CREATE INDEX IF NOT EXISTS measurements_customer_id_idx ON public.measurements(customer_id);
CREATE INDEX IF NOT EXISTS quotations_customer_id_idx ON public.quotations(customer_id);
CREATE INDEX IF NOT EXISTS quotation_items_quotation_id_idx ON public.quotation_items(quotation_id);
CREATE INDEX IF NOT EXISTS orders_customer_id_idx ON public.orders(customer_id);
CREATE INDEX IF NOT EXISTS invoices_customer_id_idx ON public.invoices(customer_id);
CREATE INDEX IF NOT EXISTS payments_invoice_id_idx ON public.payments(invoice_id);
CREATE INDEX IF NOT EXISTS production_jobs_order_id_idx ON public.production_jobs(order_id);
CREATE INDEX IF NOT EXISTS installations_order_id_idx ON public.installations(order_id);
CREATE INDEX IF NOT EXISTS purchase_order_items_po_id_idx ON public.purchase_order_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS purchase_orders_supplier_id_idx ON public.purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS customer_addresses_customer_id_idx ON public.customer_addresses(customer_id);
CREATE INDEX IF NOT EXISTS customer_notes_customer_id_idx ON public.customer_notes(customer_id);
CREATE INDEX IF NOT EXISTS documents_customer_id_idx ON public.documents(customer_id);
CREATE INDEX IF NOT EXISTS documents_order_id_idx ON public.documents(order_id);
CREATE INDEX IF NOT EXISTS stock_movements_product_id_idx ON public.stock_movements(product_id);
CREATE INDEX IF NOT EXISTS tasks_assigned_to_idx ON public.tasks(assigned_to);
CREATE INDEX IF NOT EXISTS tasks_due_date_idx ON public.tasks(due_date);
CREATE INDEX IF NOT EXISTS activity_log_created_at_idx ON public.activity_log(created_at DESC);
CREATE INDEX IF NOT EXISTS activity_log_actor_idx ON public.activity_log(actor);

-- ─── STEP 11: TRIGGER FUNCTIONS ─────────────────────────────

CREATE OR REPLACE FUNCTION public.compute_quotation_totals()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s numeric(12,2);
BEGIN
  SELECT COALESCE(SUM(line_total),0) INTO s FROM public.quotation_items WHERE quotation_id = NEW.id;
  NEW.subtotal := s;
  NEW.discount_amount := ROUND(s * NEW.discount_percent / 100, 2);
  NEW.tax_amount := ROUND((s - NEW.discount_amount) * NEW.tax_percent / 100, 2);
  NEW.total := (s - NEW.discount_amount) + NEW.tax_amount;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DO $$ BEGIN
  CREATE TRIGGER quotations_totals BEFORE INSERT OR UPDATE ON public.quotations FOR EACH ROW EXECUTE FUNCTION public.compute_quotation_totals();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.compute_quotation_item_total()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.line_total := CASE WHEN NEW.pricing_method = 'sqm'
    THEN ROUND((NEW.width_mm / 1000.0) * (NEW.drop_mm / 1000.0) * NEW.fullness * NEW.unit_price * NEW.quantity, 2)
    ELSE ROUND(NEW.unit_price * NEW.quantity, 2) END;
  RETURN NEW;
END $$;
DO $$ BEGIN
  CREATE TRIGGER quotation_items_line_total BEFORE INSERT OR UPDATE ON public.quotation_items FOR EACH ROW EXECUTE FUNCTION public.compute_quotation_item_total();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.refresh_quotation_after_item()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.quotations SET updated_at = now() WHERE id = COALESCE(NEW.quotation_id, OLD.quotation_id);
  RETURN NULL;
END $$;
DO $$ BEGIN
  CREATE TRIGGER quotation_items_refresh AFTER INSERT OR UPDATE OR DELETE ON public.quotation_items FOR EACH ROW EXECUTE FUNCTION public.refresh_quotation_after_item();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.refresh_invoice_payments()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv uuid := COALESCE(NEW.invoice_id, OLD.invoice_id); paid numeric(12,2); tot numeric(12,2);
BEGIN
  SELECT COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END),0) INTO paid FROM public.payments WHERE invoice_id = inv;
  SELECT total INTO tot FROM public.invoices WHERE id = inv;
  UPDATE public.invoices SET amount_paid = paid,
    status = CASE WHEN paid >= tot AND tot > 0 THEN 'paid' WHEN paid > 0 THEN 'partial' ELSE 'unpaid' END
  WHERE id = inv;
  RETURN NULL;
END $$;
DO $$ BEGIN
  CREATE TRIGGER payments_refresh_invoice AFTER INSERT OR UPDATE OR DELETE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.refresh_invoice_payments();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.track_order_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.order_status_history (order_id, status, changed_by) VALUES (NEW.id, NEW.status, auth.uid());
    IF TG_OP = 'UPDATE' THEN
      INSERT INTO public.notifications (title, message, type, link)
      VALUES ('Order ' || NEW.order_number || ' updated', 'Status changed to ' || replace(NEW.status,'_',' '), 'order', '/orders');
    END IF;
  END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  CREATE TRIGGER orders_status_tracking AFTER INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.track_order_status();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.notify_new_enquiry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cname text;
BEGIN
  SELECT full_name INTO cname FROM public.customers WHERE id = NEW.customer_id;
  INSERT INTO public.notifications (title, message, type, link)
  VALUES ('New enquiry ' || NEW.enquiry_number, COALESCE(cname,'A customer') || ' enquired about ' || COALESCE(NEW.product_interest,'window furnishings'), 'enquiry', '/enquiries');
  RETURN NEW;
END $$;
DO $$ BEGIN
  CREATE TRIGGER enquiries_notify AFTER INSERT ON public.enquiries FOR EACH ROW EXECUTE FUNCTION public.notify_new_enquiry();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.notify_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE num text;
BEGIN
  SELECT invoice_number INTO num FROM public.invoices WHERE id = NEW.invoice_id;
  INSERT INTO public.notifications (title, message, type, link)
  VALUES (CASE WHEN NEW.kind = 'refund' THEN 'Refund recorded' ELSE 'Payment received' END,
          '$' || NEW.amount || CASE WHEN NEW.kind = 'refund' THEN ' refunded for ' ELSE ' received for ' END || COALESCE(num,'invoice'),
          'payment', '/invoices');
  RETURN NEW;
END $$;
DO $$ BEGIN
  CREATE TRIGGER payments_notify AFTER INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.notify_payment();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.task_completed_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'done' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done') THEN NEW.completed_at := now();
  ELSIF NEW.status <> 'done' THEN NEW.completed_at := NULL; END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  CREATE TRIGGER tasks_completed_stamp BEFORE INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_completed_stamp();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.notify_task_assigned()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.assigned_to IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
    INSERT INTO public.notifications (user_id, title, message, type, link)
    VALUES (NEW.assigned_to, 'New task assigned', NEW.title, 'task', '/tasks');
  END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  CREATE TRIGGER tasks_notify AFTER INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.notify_task_assigned();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.apply_stock_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE delta numeric; p record;
BEGIN
  IF NEW.movement_type IN ('in','out') AND NEW.quantity < 0 THEN RAISE EXCEPTION 'Quantity must be positive for stock in/out'; END IF;
  delta := CASE NEW.movement_type WHEN 'out' THEN -NEW.quantity ELSE NEW.quantity END;
  UPDATE public.products SET stock_qty = stock_qty + delta WHERE id = NEW.product_id RETURNING name, stock_qty, reorder_level INTO p;
  IF delta < 0 AND p.reorder_level > 0 AND p.stock_qty <= p.reorder_level AND p.stock_qty - delta > p.reorder_level THEN
    INSERT INTO public.notifications (title, message, type, link) VALUES ('Low stock: ' || p.name, 'Only ' || p.stock_qty || ' left (reorder level ' || p.reorder_level || ')', 'stock', '/inventory');
  END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  CREATE TRIGGER stock_movements_apply AFTER INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.compute_po_item_total()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.line_total := ROUND(NEW.quantity * NEW.unit_cost, 2); RETURN NEW; END $$;
DO $$ BEGIN
  CREATE TRIGGER po_items_line_total BEFORE INSERT OR UPDATE ON public.purchase_order_items FOR EACH ROW EXECUTE FUNCTION public.compute_po_item_total();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.refresh_po_total()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE po uuid := COALESCE(NEW.purchase_order_id, OLD.purchase_order_id);
BEGIN
  UPDATE public.purchase_orders SET total = (SELECT COALESCE(SUM(line_total),0) FROM public.purchase_order_items WHERE purchase_order_id = po) WHERE id = po;
  RETURN NULL;
END $$;
DO $$ BEGIN
  CREATE TRIGGER po_items_refresh AFTER INSERT OR UPDATE OR DELETE ON public.purchase_order_items FOR EACH ROW EXECUTE FUNCTION public.refresh_po_total();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.receive_purchase_order(_po uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE it record; num text;
BEGIN
  SELECT po_number INTO num FROM public.purchase_orders WHERE id = _po;
  IF num IS NULL THEN RAISE EXCEPTION 'Supplier order not found'; END IF;
  FOR it IN SELECT * FROM public.purchase_order_items WHERE purchase_order_id = _po AND quantity > received_qty LOOP
    IF it.product_id IS NOT NULL THEN
      INSERT INTO public.stock_movements (product_id, movement_type, quantity, reference, purchase_order_id)
      VALUES (it.product_id, 'in', it.quantity - it.received_qty, num, _po);
    END IF;
    UPDATE public.purchase_order_items SET received_qty = quantity WHERE id = it.id;
  END LOOP;
  UPDATE public.purchase_orders SET status = 'received', received_date = CURRENT_DATE WHERE id = _po;
END $$;
GRANT EXECUTE ON FUNCTION public.receive_purchase_order(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.log_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j jsonb := to_jsonb(COALESCE(NEW, OLD)); label text; act text;
BEGIN
  label := COALESCE(j->>'customer_code', j->>'enquiry_number', j->>'quote_number', j->>'order_number', j->>'invoice_number', j->>'po_number', j->>'title', j->>'room', j->>'full_name');
  IF TG_TABLE_NAME = 'customers' THEN label := (j->>'full_name') || ' (' || (j->>'customer_code') || ')'; END IF;
  IF TG_TABLE_NAME = 'payments' THEN label := CASE WHEN j->>'kind' = 'refund' THEN 'Refund $' ELSE 'Payment $' END || (j->>'amount'); END IF;
  act := lower(TG_OP);
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW)->>'status') IS DISTINCT FROM (to_jsonb(OLD)->>'status') THEN act := 'status: ' || replace(COALESCE(to_jsonb(NEW)->>'status', ''), '_', ' ');
  ELSIF TG_OP = 'UPDATE' AND (to_jsonb(NEW)->>'stage') IS DISTINCT FROM (to_jsonb(OLD)->>'stage') THEN act := 'stage: ' || replace(COALESCE(to_jsonb(NEW)->>'stage', ''), '_', ' ');
  END IF;
  INSERT INTO public.activity_log (entity, entity_id, action, summary, actor) VALUES (TG_TABLE_NAME, (j->>'id')::uuid, act, label, auth.uid());
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customers','enquiries','measurements','quotations','orders','production_jobs','installations','invoices','payments','tasks','purchase_orders'] LOOP
    BEGIN EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.log_activity()', t || '_activity', t);
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END LOOP;
END $$;

-- ─── STEP 12: PUBLIC QUOTE FUNCTIONS ────────────────────────

CREATE OR REPLACE FUNCTION public.submit_quote_request(
  _full_name text, _email text, _phone text, _postcode text,
  _product_interest text, _details text, _consent boolean
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_customer uuid; v_number text;
  v_email text := nullif(lower(trim(coalesce(_email, ''))), '');
  v_phone text := nullif(trim(coalesce(_phone, '')), '');
BEGIN
  IF NOT coalesce(_consent, false) THEN RAISE EXCEPTION 'Please accept the privacy policy'; END IF;
  IF length(trim(coalesce(_full_name, ''))) < 2 OR length(_full_name) > 120 THEN RAISE EXCEPTION 'Please enter your name'; END IF;
  IF v_email IS NULL AND v_phone IS NULL THEN RAISE EXCEPTION 'Please enter an email or phone number'; END IF;
  IF v_email IS NOT NULL AND (length(v_email) > 255 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN RAISE EXCEPTION 'Please enter a valid email'; END IF;
  IF length(coalesce(v_phone, '')) > 30 OR length(coalesce(_postcode, '')) > 10 OR length(coalesce(_product_interest, '')) > 300 OR length(coalesce(_details, '')) > 2000 THEN RAISE EXCEPTION 'Input is too long'; END IF;
  IF v_email IS NOT NULL THEN SELECT id INTO v_customer FROM public.customers WHERE lower(email) = v_email ORDER BY created_at LIMIT 1; END IF;
  IF v_customer IS NULL THEN
    INSERT INTO public.customers (full_name, email, phone, postcode, customer_type, notes, created_by)
    VALUES (trim(_full_name), v_email, v_phone, nullif(trim(coalesce(_postcode, '')), ''), 'residential', 'Created from the online quote form', NULL)
    RETURNING id INTO v_customer;
  END IF;
  INSERT INTO public.enquiries (customer_id, source, product_interest, status, priority, follow_up_date, notes)
  VALUES (v_customer, 'website', nullif(trim(coalesce(_product_interest, '')), ''), 'new', 'medium', current_date + 1, nullif(trim(coalesce(_details, '')), ''))
  RETURNING enquiry_number INTO v_number;
  RETURN v_number;
END $$;
REVOKE ALL ON FUNCTION public.submit_quote_request(text,text,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_quote_request(text,text,text,text,text,text,boolean) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_quote(_token uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'quote', jsonb_build_object('quote_number', q.quote_number, 'status', q.status, 'issue_date', q.issue_date,
      'valid_until', q.valid_until, 'subtotal', q.subtotal, 'discount_percent', q.discount_percent,
      'discount_amount', q.discount_amount, 'tax_percent', q.tax_percent, 'tax_amount', q.tax_amount, 'total', q.total,
      'notes', q.notes, 'approved_at', q.approved_at, 'approved_name', q.approved_name, 'revision', q.revision),
    'customer', jsonb_build_object('full_name', c.full_name),
    'company', (SELECT jsonb_build_object('company_name', s.company_name, 'abn', s.abn, 'email', s.email, 'phone', s.phone,
      'address', s.address, 'tax_label', s.tax_label, 'quote_terms', s.quote_terms) FROM public.company_settings s WHERE s.id = 1),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('description', i.description, 'room', i.room, 'width_mm', i.width_mm,
      'drop_mm', i.drop_mm, 'quantity', i.quantity, 'line_total', i.line_total) ORDER BY i.sort_order, i.created_at)
      FROM public.quotation_items i WHERE i.quotation_id = q.id), '[]'::jsonb)
  )
  FROM public.quotations q JOIN public.customers c ON c.id = q.customer_id
  WHERE q.public_token = _token;
$$;

CREATE OR REPLACE FUNCTION public.respond_public_quote(_token uuid, _accept boolean, _name text, _signature text, _note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q record;
BEGIN
  SELECT id, quote_number, status, valid_until INTO q FROM public.quotations WHERE public_token = _token;
  IF q.id IS NULL THEN RAISE EXCEPTION 'Quote not found'; END IF;
  IF q.status IN ('accepted','declined') THEN RAISE EXCEPTION 'This quote has already been answered'; END IF;
  IF q.valid_until < CURRENT_DATE THEN RAISE EXCEPTION 'This quote has expired. Please contact us for an updated quote'; END IF;
  IF length(coalesce(_note, '')) > 1000 THEN RAISE EXCEPTION 'Note is too long'; END IF;
  IF _accept THEN
    IF length(trim(coalesce(_name, ''))) < 2 OR length(_name) > 120 THEN RAISE EXCEPTION 'Please type your full name'; END IF;
    IF coalesce(_signature, '') !~ '^data:image/png;base64,' OR length(_signature) > 400000 THEN RAISE EXCEPTION 'Please sign the quote'; END IF;
    UPDATE public.quotations SET status = 'accepted', approved_at = now(), approved_name = trim(_name), signature = _signature,
      customer_response_note = nullif(trim(coalesce(_note, '')), '') WHERE id = q.id;
    INSERT INTO public.notifications (title, message, type, link)
    VALUES ('Quote ' || q.quote_number || ' approved', trim(_name) || ' signed and approved the quote online', 'quote', '/quotations/' || q.id);
    RETURN 'accepted';
  ELSE
    UPDATE public.quotations SET status = 'declined', customer_response_note = nullif(trim(coalesce(_note, '')), '') WHERE id = q.id;
    INSERT INTO public.notifications (title, message, type, link)
    VALUES ('Quote ' || q.quote_number || ' declined', coalesce(nullif(trim(coalesce(_note, '')), ''), 'Customer declined the quote online'), 'quote', '/quotations/' || q.id);
    RETURN 'declined';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.get_public_quote(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.respond_public_quote(uuid,boolean,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_quote(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.respond_public_quote(uuid,boolean,text,text,text) TO anon, authenticated, service_role;

-- ─── STEP 13: SAMPLE DATA ───────────────────────────────────
-- Uses ON CONFLICT DO NOTHING so it is safe to run multiple times

INSERT INTO public.company_settings (id, company_name, abn, email, phone, address, website, bank_details, quote_terms, currency, tax_label, tax_rate)
VALUES (1, 'CurtainFlow Interiors', '51 824 753 556', 'hello@curtainflow.com', '+91 98765 43210', '18 Business Park, Ahmedabad, Gujarat 380001', 'www.curtainflow.com',
 'HDFC Bank · A/C: 1234 5678 9012 · IFSC: HDFC0001234', '50% advance required. Balance due on installation. Custom-made products are non-refundable.', 'INR', 'GST', 18)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.suppliers (id, name, contact_person, email, phone, address, lead_time_days) VALUES
 ('5a000000-0000-4000-8000-000000000001','Warwick Fabrics','Hannah Lee','orders@warwick.example.com','+91 98700 11201','Mumbai, Maharashtra',10),
 ('5a000000-0000-4000-8000-000000000002','Wilson Fabrics','Marcus Grant','trade@wilson.example.com','+91 98700 33380','Surat, Gujarat',14),
 ('5a000000-0000-4000-8000-000000000003','Silent Gliss','Priya Nair','sales@silentgliss.example.com','+91 98700 77720','Pune, Maharashtra',7),
 ('5a000000-0000-4000-8000-000000000004','Luxaflex Trade','Tom Hughes','trade@luxaflex.example.com','+91 1300 55019','Delhi',21),
 ('5a000000-0000-4000-8000-000000000005','Rowley Hardware','Ella Brooks','info@rowley.example.com','+91 98700 44410','Ahmedabad, Gujarat',5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, name, sku, category, supplier_id, color, pricing_method, unit_price, stock_qty, reorder_level) VALUES
 ('9b000000-0000-4000-8000-000000000001','Linen Look Sheer','FAB-SHR-001','fabric','5a000000-0000-4000-8000-000000000001','Ivory','sqm',3800.00,120,30),
 ('9b000000-0000-4000-8000-000000000002','Blockout Velvet','FAB-BLK-002','fabric','5a000000-0000-4000-8000-000000000002','Charcoal','sqm',5800.00,64,25),
 ('9b000000-0000-4000-8000-000000000003','Belgian Linen','FAB-LIN-003','fabric','5a000000-0000-4000-8000-000000000001','Natural','sqm',7500.00,18,20),
 ('9b000000-0000-4000-8000-000000000004','Thermal Dimout','FAB-DIM-004','fabric','5a000000-0000-4000-8000-000000000002','Stone','sqm',4600.00,90,30),
 ('9b000000-0000-4000-8000-000000000005','Roller Blind - Blockout','BLD-ROL-005','blind','5a000000-0000-4000-8000-000000000004','White','sqm',9000.00,40,10),
 ('9b000000-0000-4000-8000-000000000006','Roman Blind','BLD-ROM-006','blind','5a000000-0000-4000-8000-000000000004','Oatmeal','sqm',11500.00,22,8),
 ('9b000000-0000-4000-8000-000000000007','Venetian Timber Blind','BLD-VEN-007','blind','5a000000-0000-4000-8000-000000000004','Walnut','sqm',13200.00,12,6),
 ('9b000000-0000-4000-8000-000000000008','Motorised Track','TRK-MOT-008','track','5a000000-0000-4000-8000-000000000003','Silver','unit',34000.00,15,5),
 ('9b000000-0000-4000-8000-000000000009','S-Fold Track System','TRK-SFD-009','track','5a000000-0000-4000-8000-000000000003','White','unit',15000.00,34,10),
 ('9b000000-0000-4000-8000-000000000010','Brass Tieback Set','ACC-TIE-010','accessory','5a000000-0000-4000-8000-000000000005','Brass','unit',3100.00,80,20),
 ('9b000000-0000-4000-8000-000000000011','Installation Labour','SRV-INS-011','service',NULL,NULL,'unit',6800.00,0,0),
 ('9b000000-0000-4000-8000-000000000012','Smart Hub Controller','ACC-HUB-012','accessory','5a000000-0000-4000-8000-000000000003','Black','unit',21000.00,4,5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.customers (id, full_name, email, phone, address, suburb, state, postcode, customer_type, notes, created_at) VALUES
 ('c0000000-0000-4000-8000-000000000001','Priya Sharma','priya.sharma@example.com','98765 10101','12 Shahibaug Road','Ahmedabad','Gujarat','380004','residential','Prefers neutral tones', now() - interval '150 days'),
 ('c0000000-0000-4000-8000-000000000002','Rahul Mehta','rahul.mehta@example.com','98765 20202','45 C.G. Road','Ahmedabad','Gujarat','380009','residential',NULL, now() - interval '130 days'),
 ('c0000000-0000-4000-8000-000000000003','Taj Palace Hotel','facilities@tajpalace.example.com','(079) 2755 8800','1 Sardar Patel Marg','Ahmedabad','Gujarat','380001','commercial','48 rooms refurbishment', now() - interval '120 days'),
 ('c0000000-0000-4000-8000-000000000004','Sneha Patel','sneha.patel@example.com','98765 30303','8 Bodakdev Cross Road','Ahmedabad','Gujarat','380054','residential',NULL, now() - interval '95 days'),
 ('c0000000-0000-4000-8000-000000000005','Arjun Desai','arjun.desai@example.com','98765 40404','27 Vastrapur Lake Road','Ahmedabad','Gujarat','380015','residential','Has two kids - prefers blockout', now() - interval '80 days'),
 ('c0000000-0000-4000-8000-000000000006','Greenleaf Dental','admin@greenleaf.example.com','(079) 2755 4040','210 S.G. Highway','Ahmedabad','Gujarat','380051','commercial',NULL, now() - interval '62 days'),
 ('c0000000-0000-4000-8000-000000000007','Meera Joshi','meera.joshi@example.com','98765 50505','3 Paldi Cross Road','Ahmedabad','Gujarat','380007','residential',NULL, now() - interval '45 days'),
 ('c0000000-0000-4000-8000-000000000008','Nikhil Gupta','nikhil.gupta@example.com','98765 60606','91 Maninagar Road','Ahmedabad','Gujarat','380008','residential',NULL, now() - interval '30 days'),
 ('c0000000-0000-4000-8000-000000000009','Anjali Thakkar','anjali.t@example.com','98765 70707','16 Bopal Ring Road','Ahmedabad','Gujarat','380058','residential',NULL, now() - interval '18 days'),
 ('c0000000-0000-4000-8000-000000000010','Summit Offices','ops@summitoffices.example.com','(079) 2755 9090','77 Law Garden Road','Ahmedabad','Gujarat','380006','commercial','Level 4-6 fitout', now() - interval '7 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.enquiries (id, customer_id, source, product_interest, status, priority, follow_up_date, notes, created_at) VALUES
 ('e0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','website','Sheer curtains','won','medium',NULL,'Living + dining', now() - interval '148 days'),
 ('e0000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000002','referral','Blockout curtains','won','high',NULL,NULL, now() - interval '128 days'),
 ('e0000000-0000-4000-8000-000000000003','c0000000-0000-4000-8000-000000000003','phone','Motorised curtains','won','high',NULL,'Commercial tender', now() - interval '118 days'),
 ('e0000000-0000-4000-8000-000000000004','c0000000-0000-4000-8000-000000000004','showroom','Roman blinds','won','medium',NULL,NULL, now() - interval '92 days'),
 ('e0000000-0000-4000-8000-000000000005','c0000000-0000-4000-8000-000000000005','facebook','Roller blinds','quoted','medium',current_date + 2,NULL, now() - interval '78 days'),
 ('e0000000-0000-4000-8000-000000000006','c0000000-0000-4000-8000-000000000006','google','Venetian blinds','won','low',NULL,NULL, now() - interval '60 days'),
 ('e0000000-0000-4000-8000-000000000007','c0000000-0000-4000-8000-000000000007','instagram','Linen curtains','measure_booked','medium',current_date + 1,NULL, now() - interval '40 days'),
 ('e0000000-0000-4000-8000-000000000008','c0000000-0000-4000-8000-000000000008','website','S-Fold curtains','contacted','medium',current_date,NULL, now() - interval '25 days'),
 ('e0000000-0000-4000-8000-000000000009','c0000000-0000-4000-8000-000000000009','referral','Thermal curtains','new','high',current_date + 3,NULL, now() - interval '5 days'),
 ('e0000000-0000-4000-8000-000000000010','c0000000-0000-4000-8000-000000000010','phone','Office roller blinds','new','high',current_date + 1,'3 floors', now() - interval '2 days'),
 ('e0000000-0000-4000-8000-000000000011','c0000000-0000-4000-8000-000000000002','website','Bedroom sheers','lost','low',NULL,'Went with competitor', now() - interval '50 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.measurements (customer_id, enquiry_id, room, window_name, width_mm, drop_mm, mount_type, control_side, scheduled_date, status, notes) VALUES
 ('c0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','Living Room','Main window',2400,2600,'outside','left',current_date - 140,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','Dining','Bay window',1800,2400,'outside','right',current_date - 140,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000002','Master Bedroom','Window 1',2100,2400,'outside','left',current_date - 120,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000004','e0000000-0000-4000-8000-000000000004','Kitchen','Above sink',1200,1100,'inside','right',current_date - 88,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000005','e0000000-0000-4000-8000-000000000005','Bedroom 2','Window',1500,1600,'inside','left',current_date - 72,'completed',NULL),
 ('c0000000-0000-4000-8000-000000000007','e0000000-0000-4000-8000-000000000007','Lounge','Sliding door',3200,2700,'outside','centre',current_date + 1,'scheduled','Call 30 mins before'),
 ('c0000000-0000-4000-8000-000000000008','e0000000-0000-4000-8000-000000000008','Living Room','Corner window',2800,2500,'outside','left',current_date + 4,'scheduled',NULL);

INSERT INTO public.quotations (id, customer_id, enquiry_id, status, issue_date, valid_until, discount_percent, tax_percent, notes, created_at) VALUES
 ('a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','accepted',current_date - 138,current_date - 108,5,18,NULL, now() - interval '138 days'),
 ('a0000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000002','accepted',current_date - 118,current_date - 88,0,18,NULL, now() - interval '118 days'),
 ('a0000000-0000-4000-8000-000000000003','c0000000-0000-4000-8000-000000000003','e0000000-0000-4000-8000-000000000003','accepted',current_date - 110,current_date - 80,10,18,'Commercial pricing applied', now() - interval '110 days'),
 ('a0000000-0000-4000-8000-000000000004','c0000000-0000-4000-8000-000000000004','e0000000-0000-4000-8000-000000000004','accepted',current_date - 85,current_date - 55,0,18,NULL, now() - interval '85 days'),
 ('a0000000-0000-4000-8000-000000000005','c0000000-0000-4000-8000-000000000005','e0000000-0000-4000-8000-000000000005','sent',current_date - 10,current_date + 20,0,18,NULL, now() - interval '10 days'),
 ('a0000000-0000-4000-8000-000000000006','c0000000-0000-4000-8000-000000000006','e0000000-0000-4000-8000-000000000006','accepted',current_date - 55,current_date - 25,5,18,NULL, now() - interval '55 days'),
 ('a0000000-0000-4000-8000-000000000007','c0000000-0000-4000-8000-000000000008','e0000000-0000-4000-8000-000000000008','draft',current_date - 1,current_date + 29,0,18,NULL, now() - interval '1 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.quotation_items (quotation_id, product_id, description, room, pricing_method, width_mm, drop_mm, fullness, quantity, unit_price, sort_order) VALUES
 ('a0000000-0000-4000-8000-000000000001','9b000000-0000-4000-8000-000000000001','Linen Look Sheer - Ivory','Living Room','sqm',2400,2600,2.2,1,3800,1),
 ('a0000000-0000-4000-8000-000000000001','9b000000-0000-4000-8000-000000000001','Linen Look Sheer - Ivory','Dining','sqm',1800,2400,2.2,1,3800,2),
 ('a0000000-0000-4000-8000-000000000001','9b000000-0000-4000-8000-000000000009','S-Fold Track System','Living + Dining','unit',0,0,1,2,15000,3),
 ('a0000000-0000-4000-8000-000000000001','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,3,6800,4),
 ('a0000000-0000-4000-8000-000000000002','9b000000-0000-4000-8000-000000000002','Blockout Velvet - Charcoal','Master Bedroom','sqm',2100,2400,2.0,1,5800,1),
 ('a0000000-0000-4000-8000-000000000002','9b000000-0000-4000-8000-000000000010','Brass Tieback Set','Master Bedroom','unit',0,0,1,2,3100,2),
 ('a0000000-0000-4000-8000-000000000002','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,2,6800,3),
 ('a0000000-0000-4000-8000-000000000003','9b000000-0000-4000-8000-000000000004','Thermal Dimout - Stone','Guest rooms','sqm',2000,2500,2.0,32,4600,1),
 ('a0000000-0000-4000-8000-000000000003','9b000000-0000-4000-8000-000000000008','Motorised Track','Guest rooms','unit',0,0,1,32,34000,2),
 ('a0000000-0000-4000-8000-000000000004','9b000000-0000-4000-8000-000000000006','Roman Blind - Oatmeal','Kitchen','sqm',1200,1100,1,1,11500,1),
 ('a0000000-0000-4000-8000-000000000004','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,1,6800,2),
 ('a0000000-0000-4000-8000-000000000005','9b000000-0000-4000-8000-000000000005','Roller Blind - Blockout White','Bedroom 2','sqm',1500,1600,1,1,9000,1),
 ('a0000000-0000-4000-8000-000000000005','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,1,6800,2),
 ('a0000000-0000-4000-8000-000000000006','9b000000-0000-4000-8000-000000000007','Venetian Timber Blind - Walnut','Surgery rooms','sqm',1400,1500,1,6,13200,1),
 ('a0000000-0000-4000-8000-000000000006','9b000000-0000-4000-8000-000000000011','Installation Labour',NULL,'unit',0,0,1,4,6800,2),
 ('a0000000-0000-4000-8000-000000000007','9b000000-0000-4000-8000-000000000009','S-Fold Track System','Living Room','unit',0,0,1,1,15000,1),
 ('a0000000-0000-4000-8000-000000000007','9b000000-0000-4000-8000-000000000001','Linen Look Sheer - Ivory','Living Room','sqm',2800,2500,2.2,1,3800,2);

INSERT INTO public.orders (id, customer_id, quotation_id, status, order_date, expected_date, subtotal, tax_amount, total, created_at)
SELECT v.id, q.customer_id, q.id, v.status, v.odate, v.edate, q.subtotal - q.discount_amount, q.tax_amount, q.total, v.odate::timestamptz
FROM (VALUES
 ('0d000000-0000-4000-8000-000000000001'::uuid,'a0000000-0000-4000-8000-000000000001'::uuid,'completed',current_date - 130,current_date - 100),
 ('0d000000-0000-4000-8000-000000000002'::uuid,'a0000000-0000-4000-8000-000000000002'::uuid,'completed',current_date - 110,current_date - 85),
 ('0d000000-0000-4000-8000-000000000003'::uuid,'a0000000-0000-4000-8000-000000000003'::uuid,'in_production',current_date - 100,current_date + 10),
 ('0d000000-0000-4000-8000-000000000004'::uuid,'a0000000-0000-4000-8000-000000000004'::uuid,'installed',current_date - 80,current_date - 45),
 ('0d000000-0000-4000-8000-000000000005'::uuid,'a0000000-0000-4000-8000-000000000006'::uuid,'ready_for_install',current_date - 50,current_date + 3)
) AS v(id, qid, status, odate, edate)
JOIN public.quotations q ON q.id = v.qid
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.production_jobs (order_id, title, stage, priority, start_date, due_date, notes) VALUES
 ('0d000000-0000-4000-8000-000000000003','Thermal dimout curtains x32','sewing','high',current_date - 20,current_date + 5,'Batch 2 of 3'),
 ('0d000000-0000-4000-8000-000000000003','Motorised track assembly x32','fabric_ordered','high',current_date - 5,current_date + 8,NULL),
 ('0d000000-0000-4000-8000-000000000005','Walnut venetians x6','ready','medium',current_date - 30,current_date - 4,NULL),
 ('0d000000-0000-4000-8000-000000000004','Roman blind - kitchen','ready','low',current_date - 70,current_date - 55,NULL);

INSERT INTO public.installations (order_id, scheduled_date, time_slot, status, address, notes) VALUES
 ('0d000000-0000-4000-8000-000000000001',current_date - 102,'morning','completed','12 Shahibaug Road, Ahmedabad 380004',NULL),
 ('0d000000-0000-4000-8000-000000000002',current_date - 86,'afternoon','completed','45 C.G. Road, Ahmedabad 380009',NULL),
 ('0d000000-0000-4000-8000-000000000004',current_date - 46,'morning','completed','8 Bodakdev Cross Road, Ahmedabad 380054',NULL),
 ('0d000000-0000-4000-8000-000000000005',current_date + 3,'morning','scheduled','210 S.G. Highway, Ahmedabad 380051','After-hours access via loading dock');

INSERT INTO public.invoices (id, customer_id, order_id, issue_date, due_date, subtotal, tax_amount, total, created_at)
SELECT v.id, o.customer_id, o.id, v.idate, v.ddate, o.subtotal, o.tax_amount, o.total, v.idate::timestamptz
FROM (VALUES
 ('1e000000-0000-4000-8000-000000000001'::uuid,'0d000000-0000-4000-8000-000000000001'::uuid,current_date - 128,current_date - 114),
 ('1e000000-0000-4000-8000-000000000002'::uuid,'0d000000-0000-4000-8000-000000000002'::uuid,current_date - 108,current_date - 94),
 ('1e000000-0000-4000-8000-000000000003'::uuid,'0d000000-0000-4000-8000-000000000003'::uuid,current_date - 98,current_date - 84),
 ('1e000000-0000-4000-8000-000000000004'::uuid,'0d000000-0000-4000-8000-000000000004'::uuid,current_date - 44,current_date - 30),
 ('1e000000-0000-4000-8000-000000000005'::uuid,'0d000000-0000-4000-8000-000000000005'::uuid,current_date - 48,current_date + 7)
) AS v(id, oid, idate, ddate)
JOIN public.orders o ON o.id = v.oid
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.payments (invoice_id, amount, method, paid_on, reference)
SELECT i.id, ROUND(i.total * v.pct, 2), v.method, current_date - v.days, v.ref
FROM (VALUES
 ('1e000000-0000-4000-8000-000000000001'::uuid, 1.0, 'bank_transfer', 120, 'NEFT-88211'),
 ('1e000000-0000-4000-8000-000000000002'::uuid, 1.0, 'upi', 100, 'UPI-4421'),
 ('1e000000-0000-4000-8000-000000000003'::uuid, 0.5, 'bank_transfer', 95, 'Advance 50%'),
 ('1e000000-0000-4000-8000-000000000003'::uuid, 0.2, 'upi', 20, 'Progress payment'),
 ('1e000000-0000-4000-8000-000000000004'::uuid, 1.0, 'cash', 40, 'Paid on install'),
 ('1e000000-0000-4000-8000-000000000005'::uuid, 0.5, 'upi', 45, 'Advance')
) AS v(iid, pct, method, days, ref)
JOIN public.invoices i ON i.id = v.iid;

INSERT INTO public.notifications (title, message, type, link, created_at) VALUES
 ('Low stock: Belgian Linen', 'Stock is below the reorder level (18 of 20 sqm).', 'stock', '/products', now() - interval '3 hours'),
 ('Installation coming up', 'Greenleaf Dental installation is scheduled in 3 days.', 'installation', '/installations', now() - interval '1 hours');

-- ─── DONE ───────────────────────────────────────────────────
-- All tables, functions, triggers, policies and sample data are ready.
-- Sign up / log in to your app and you will see data in all modules.

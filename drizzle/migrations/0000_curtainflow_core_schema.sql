
CREATE TYPE public.app_role AS ENUM ('admin','manager','sales','measurer','production','installer','accounts');

CREATE TABLE public.profiles (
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

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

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

CREATE POLICY "Staff or self can view profiles" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_staff(auth.uid()));
CREATE POLICY "Self or admin can update profiles" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.has_role(auth.uid(),'admin'))
  WITH CHECK (id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admin can delete profiles" ON public.profiles FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "Staff or self can view roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_staff(auth.uid()));
CREATE POLICY "Admin can add roles" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admin can update roles" ON public.user_roles FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admin can remove roles" ON public.user_roles FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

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

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE SEQUENCE public.customer_seq START 1001;
CREATE SEQUENCE public.enquiry_seq START 2001;
CREATE SEQUENCE public.quote_seq START 3001;
CREATE SEQUENCE public.order_seq START 4001;
CREATE SEQUENCE public.invoice_seq START 5001;
GRANT USAGE, SELECT ON SEQUENCE public.customer_seq, public.enquiry_seq, public.quote_seq, public.order_seq, public.invoice_seq TO authenticated, service_role;

CREATE TABLE public.customers (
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

CREATE TABLE public.enquiries (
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

CREATE TABLE public.measurements (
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

CREATE TABLE public.suppliers (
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

CREATE TABLE public.products (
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

CREATE TABLE public.quotations (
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
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotations TO authenticated;
GRANT ALL ON public.quotations TO service_role;

CREATE TABLE public.quotation_items (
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

CREATE TABLE public.orders (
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

CREATE TABLE public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status text NOT NULL,
  changed_by uuid,
  changed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.order_status_history TO authenticated;
GRANT ALL ON public.order_status_history TO service_role;

CREATE TABLE public.production_jobs (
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

CREATE TABLE public.installations (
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

CREATE TABLE public.invoices (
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

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL DEFAULT 'bank_transfer',
  paid_on date NOT NULL DEFAULT current_date,
  reference text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;

CREATE TABLE public.notifications (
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
CREATE POLICY "Staff view own or team notifications" ON public.notifications FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()) AND (user_id IS NULL OR user_id = auth.uid()));
CREATE POLICY "Staff create notifications" ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff update visible notifications" ON public.notifications FOR UPDATE TO authenticated
  USING (public.is_staff(auth.uid()) AND (user_id IS NULL OR user_id = auth.uid()))
  WITH CHECK (public.is_staff(auth.uid()) AND (user_id IS NULL OR user_id = auth.uid()));
CREATE POLICY "Staff delete visible notifications" ON public.notifications FOR DELETE TO authenticated
  USING (public.is_staff(auth.uid()) AND (user_id IS NULL OR user_id = auth.uid()));

CREATE TABLE public.company_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name text NOT NULL DEFAULT 'CurtainFlow Interiors',
  abn text,
  email text,
  phone text,
  address text,
  website text,
  currency text NOT NULL DEFAULT 'AUD',
  tax_label text NOT NULL DEFAULT 'GST',
  tax_rate numeric(5,2) NOT NULL DEFAULT 10,
  quote_validity_days integer NOT NULL DEFAULT 30,
  invoice_due_days integer NOT NULL DEFAULT 14,
  bank_details text,
  quote_terms text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.company_settings TO authenticated;
GRANT ALL ON public.company_settings TO service_role;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view settings" ON public.company_settings FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Admin update settings" ON public.company_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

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
    ('payments', '{admin,manager,accounts}')
  ) AS t(tbl, roles) LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tbl);
    EXECUTE format('CREATE POLICY "Staff can view" ON public.%I FOR SELECT TO authenticated USING (public.is_staff(auth.uid()))', r.tbl);
    EXECUTE format('CREATE POLICY "Permitted roles can create" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_any_role(auth.uid(), %L::public.app_role[]))', r.tbl, r.roles);
    EXECUTE format('CREATE POLICY "Permitted roles can edit" ON public.%I FOR UPDATE TO authenticated USING (public.has_any_role(auth.uid(), %L::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), %L::public.app_role[]))', r.tbl, r.roles, r.roles);
    EXECUTE format('CREATE POLICY "Admins and managers can delete" ON public.%I FOR DELETE TO authenticated USING (public.has_any_role(auth.uid(), ''{admin,manager}''::public.app_role[]))', r.tbl);
  END LOOP;
END $$;

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can view history" ON public.order_status_history FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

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
CREATE TRIGGER quotations_totals BEFORE INSERT OR UPDATE ON public.quotations
  FOR EACH ROW EXECUTE FUNCTION public.compute_quotation_totals();

CREATE OR REPLACE FUNCTION public.compute_quotation_item_total()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.line_total := CASE WHEN NEW.pricing_method = 'sqm'
    THEN ROUND((NEW.width_mm / 1000.0) * (NEW.drop_mm / 1000.0) * NEW.fullness * NEW.unit_price * NEW.quantity, 2)
    ELSE ROUND(NEW.unit_price * NEW.quantity, 2) END;
  RETURN NEW;
END $$;
CREATE TRIGGER quotation_items_line_total BEFORE INSERT OR UPDATE ON public.quotation_items
  FOR EACH ROW EXECUTE FUNCTION public.compute_quotation_item_total();

CREATE OR REPLACE FUNCTION public.refresh_quotation_after_item()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.quotations SET updated_at = now() WHERE id = COALESCE(NEW.quotation_id, OLD.quotation_id);
  RETURN NULL;
END $$;
CREATE TRIGGER quotation_items_refresh AFTER INSERT OR UPDATE OR DELETE ON public.quotation_items
  FOR EACH ROW EXECUTE FUNCTION public.refresh_quotation_after_item();

CREATE OR REPLACE FUNCTION public.refresh_invoice_payments()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv uuid := COALESCE(NEW.invoice_id, OLD.invoice_id); paid numeric(12,2); tot numeric(12,2);
BEGIN
  SELECT COALESCE(SUM(amount),0) INTO paid FROM public.payments WHERE invoice_id = inv;
  SELECT total INTO tot FROM public.invoices WHERE id = inv;
  UPDATE public.invoices SET amount_paid = paid,
    status = CASE WHEN paid >= tot AND tot > 0 THEN 'paid' WHEN paid > 0 THEN 'partial' ELSE 'unpaid' END
  WHERE id = inv;
  RETURN NULL;
END $$;
CREATE TRIGGER payments_refresh_invoice AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.refresh_invoice_payments();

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
CREATE TRIGGER orders_status_tracking AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.track_order_status();

CREATE OR REPLACE FUNCTION public.notify_new_enquiry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cname text;
BEGIN
  SELECT full_name INTO cname FROM public.customers WHERE id = NEW.customer_id;
  INSERT INTO public.notifications (title, message, type, link)
  VALUES ('New enquiry ' || NEW.enquiry_number, COALESCE(cname,'A customer') || ' enquired about ' || COALESCE(NEW.product_interest,'window furnishings'), 'enquiry', '/enquiries');
  RETURN NEW;
END $$;
CREATE TRIGGER enquiries_notify AFTER INSERT ON public.enquiries
  FOR EACH ROW EXECUTE FUNCTION public.notify_new_enquiry();

CREATE OR REPLACE FUNCTION public.notify_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE num text;
BEGIN
  SELECT invoice_number INTO num FROM public.invoices WHERE id = NEW.invoice_id;
  INSERT INTO public.notifications (title, message, type, link)
  VALUES ('Payment received', '$' || NEW.amount || ' received for ' || COALESCE(num,'invoice'), 'payment', '/invoices');
  RETURN NEW;
END $$;
CREATE TRIGGER payments_notify AFTER INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.notify_payment();

CREATE INDEX ON public.enquiries(customer_id);
CREATE INDEX ON public.measurements(customer_id);
CREATE INDEX ON public.quotations(customer_id);
CREATE INDEX ON public.quotation_items(quotation_id);
CREATE INDEX ON public.orders(customer_id);
CREATE INDEX ON public.invoices(customer_id);
CREATE INDEX ON public.payments(invoice_id);
CREATE INDEX ON public.production_jobs(order_id);
CREATE INDEX ON public.installations(order_id);

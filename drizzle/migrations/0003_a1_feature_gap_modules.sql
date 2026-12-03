-- TASKS
CREATE TABLE public.tasks (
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
CREATE POLICY "Staff can view" ON public.tasks FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Staff can create" ON public.tasks FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Staff can edit" ON public.tasks FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Admins and managers can delete" ON public.tasks FOR DELETE TO authenticated USING (public.has_any_role(auth.uid(), '{admin,manager}'::public.app_role[]));
CREATE INDEX ON public.tasks(assigned_to);
CREATE INDEX ON public.tasks(due_date);

CREATE OR REPLACE FUNCTION public.task_completed_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'done' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'done') THEN NEW.completed_at := now();
  ELSIF NEW.status <> 'done' THEN NEW.completed_at := NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tasks_completed_stamp BEFORE INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_completed_stamp();

CREATE OR REPLACE FUNCTION public.notify_task_assigned()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.assigned_to IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) THEN
    INSERT INTO public.notifications (user_id, title, message, type, link)
    VALUES (NEW.assigned_to, 'New task assigned', NEW.title, 'task', '/tasks');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tasks_notify AFTER INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.notify_task_assigned();

-- PURCHASE ORDERS
CREATE SEQUENCE IF NOT EXISTS public.po_seq START 1001;
CREATE TABLE public.purchase_orders (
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
CREATE TABLE public.purchase_order_items (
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
CREATE INDEX ON public.purchase_order_items(purchase_order_id);
CREATE INDEX ON public.purchase_orders(supplier_id);

-- CUSTOMER ADDRESSES & NOTES
CREATE TABLE public.customer_addresses (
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
CREATE INDEX ON public.customer_addresses(customer_id);

CREATE TABLE public.customer_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'note',
  body text NOT NULL,
  created_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_notes TO authenticated;
GRANT ALL ON public.customer_notes TO service_role;
CREATE INDEX ON public.customer_notes(customer_id);

-- DOCUMENTS
CREATE TABLE public.documents (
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
CREATE INDEX ON public.documents(customer_id);
CREATE INDEX ON public.documents(order_id);

-- STOCK MOVEMENTS
CREATE TABLE public.stock_movements (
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
CREATE INDEX ON public.stock_movements(product_id);

CREATE OR REPLACE FUNCTION public.apply_stock_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE delta numeric; p record;
BEGIN
  IF NEW.movement_type IN ('in','out') AND NEW.quantity < 0 THEN
    RAISE EXCEPTION 'Quantity must be positive for stock in/out';
  END IF;
  delta := CASE NEW.movement_type WHEN 'out' THEN -NEW.quantity ELSE NEW.quantity END;
  UPDATE public.products SET stock_qty = stock_qty + delta WHERE id = NEW.product_id
    RETURNING name, stock_qty, reorder_level INTO p;
  IF delta < 0 AND p.reorder_level > 0 AND p.stock_qty <= p.reorder_level AND p.stock_qty - delta > p.reorder_level THEN
    INSERT INTO public.notifications (title, message, type, link)
    VALUES ('Low stock: ' || p.name, 'Only ' || p.stock_qty || ' left (reorder level ' || p.reorder_level || ')', 'stock', '/inventory');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stock_movements_apply AFTER INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();

-- PO item totals
CREATE OR REPLACE FUNCTION public.compute_po_item_total()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.line_total := ROUND(NEW.quantity * NEW.unit_cost, 2); RETURN NEW; END $$;
CREATE TRIGGER po_items_line_total BEFORE INSERT OR UPDATE ON public.purchase_order_items FOR EACH ROW EXECUTE FUNCTION public.compute_po_item_total();

CREATE OR REPLACE FUNCTION public.refresh_po_total()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE po uuid := COALESCE(NEW.purchase_order_id, OLD.purchase_order_id);
BEGIN
  UPDATE public.purchase_orders SET total = (SELECT COALESCE(SUM(line_total),0) FROM public.purchase_order_items WHERE purchase_order_id = po) WHERE id = po;
  RETURN NULL;
END $$;
CREATE TRIGGER po_items_refresh AFTER INSERT OR UPDATE OR DELETE ON public.purchase_order_items FOR EACH ROW EXECUTE FUNCTION public.refresh_po_total();

-- Receive a purchase order into stock (runs with caller's permissions)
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

-- Role-based policies (same pattern as existing modules)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('purchase_orders', '{admin,manager,production,accounts}'),
    ('purchase_order_items', '{admin,manager,production,accounts}'),
    ('customer_addresses', '{admin,manager,sales}'),
    ('documents', '{admin,manager,sales,measurer,production,installer,accounts}')
  ) AS t(tbl, roles) LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tbl);
    EXECUTE format('CREATE POLICY "Staff can view" ON public.%I FOR SELECT TO authenticated USING (public.is_staff(auth.uid()))', r.tbl);
    EXECUTE format('CREATE POLICY "Permitted roles can create" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_any_role(auth.uid(), %L::public.app_role[]))', r.tbl, r.roles);
    EXECUTE format('CREATE POLICY "Permitted roles can edit" ON public.%I FOR UPDATE TO authenticated USING (public.has_any_role(auth.uid(), %L::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), %L::public.app_role[]))', r.tbl, r.roles, r.roles);
    EXECUTE format('CREATE POLICY "Admins and managers can delete" ON public.%I FOR DELETE TO authenticated USING (public.has_any_role(auth.uid(), ''{admin,manager}''::public.app_role[]))', r.tbl);
  END LOOP;
END $$;

ALTER TABLE public.customer_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can view" ON public.customer_notes FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Staff can add notes" ON public.customer_notes FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Author or manager can edit" ON public.customer_notes FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.has_any_role(auth.uid(), '{admin,manager}'::public.app_role[]))
  WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Author or manager can delete" ON public.customer_notes FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.has_any_role(auth.uid(), '{admin,manager}'::public.app_role[]));

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can view" ON public.stock_movements FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Stock roles can record" ON public.stock_movements FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(auth.uid(), '{admin,manager,production}'::public.app_role[]));

-- QUOTE APPROVAL & REVISIONS
ALTER TABLE public.quotations
  ADD COLUMN public_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN approved_name text,
  ADD COLUMN signature text,
  ADD COLUMN customer_response_note text,
  ADD COLUMN revision integer NOT NULL DEFAULT 1,
  ADD COLUMN parent_quote_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX quotations_public_token_key ON public.quotations(public_token);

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
REVOKE ALL ON FUNCTION public.respond_public_quote(uuid, boolean, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_quote(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.respond_public_quote(uuid, boolean, text, text, text) TO anon, authenticated, service_role;

-- REFUNDS
ALTER TABLE public.payments ADD COLUMN kind text NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment','refund'));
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

-- ACTIVITY LOG
CREATE TABLE public.activity_log (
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
CREATE POLICY "Staff can view" ON public.activity_log FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE INDEX ON public.activity_log(created_at DESC);
CREATE INDEX ON public.activity_log(actor);

CREATE OR REPLACE FUNCTION public.log_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j jsonb := to_jsonb(COALESCE(NEW, OLD)); label text; act text;
BEGIN
  label := COALESCE(j->>'customer_code', j->>'enquiry_number', j->>'quote_number', j->>'order_number', j->>'invoice_number',
    j->>'po_number', j->>'title', j->>'room', j->>'full_name');
  IF TG_TABLE_NAME = 'customers' THEN label := (j->>'full_name') || ' (' || (j->>'customer_code') || ')'; END IF;
  IF TG_TABLE_NAME = 'payments' THEN label := CASE WHEN j->>'kind' = 'refund' THEN 'Refund $' ELSE 'Payment $' END || (j->>'amount'); END IF;
  act := lower(TG_OP);
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW)->>'status') IS DISTINCT FROM (to_jsonb(OLD)->>'status') THEN
    act := 'status: ' || replace(COALESCE(to_jsonb(NEW)->>'status', ''), '_', ' ');
  ELSIF TG_OP = 'UPDATE' AND (to_jsonb(NEW)->>'stage') IS DISTINCT FROM (to_jsonb(OLD)->>'stage') THEN
    act := 'stage: ' || replace(COALESCE(to_jsonb(NEW)->>'stage', ''), '_', ' ');
  END IF;
  INSERT INTO public.activity_log (entity, entity_id, action, summary, actor)
  VALUES (TG_TABLE_NAME, (j->>'id')::uuid, act, label, auth.uid());
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customers','enquiries','measurements','quotations','orders','production_jobs','installations','invoices','payments','tasks','purchase_orders'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.log_activity()', t || '_activity', t);
  END LOOP;
END $$;
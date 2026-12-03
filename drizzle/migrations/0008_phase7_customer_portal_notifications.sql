-- Phase 7: Customer Tracking Portal & Notification Triggers

-- 1. Add unique public_token to orders if not exists
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS public_token uuid DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS orders_public_token_idx ON public.orders(public_token);

-- 2. Backfill existing orders with a public_token
UPDATE public.orders SET public_token = gen_random_uuid() WHERE public_token IS NULL;

-- 3. Public RPC: Get order status for customer tracking portal (no login required)
CREATE OR REPLACE FUNCTION public.get_public_order_status(_token uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'order', jsonb_build_object(
      'order_number', o.order_number,
      'status', o.status,
      'order_date', o.order_date,
      'expected_date', o.expected_date,
      'subtotal', o.subtotal,
      'tax_amount', o.tax_amount,
      'total', o.total,
      'notes', o.notes
    ),
    'customer', jsonb_build_object(
      'full_name', c.full_name,
      'suburb', c.suburb,
      'state', c.state
    ),
    'company', (
      SELECT jsonb_build_object(
        'company_name', s.company_name,
        'email', s.email,
        'phone', s.phone,
        'address', s.address
      )
      FROM public.company_settings s
      WHERE s.id = 1
    ),
    'items', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'room_name', oi.room_name,
          'description', oi.description,
          'width_mm', oi.width_mm,
          'drop_mm', oi.drop_mm,
          'quantity', oi.quantity
        )
      )
      FROM public.order_items oi
      WHERE oi.order_id = o.id
    ), '[]'::jsonb),
    'installations', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'scheduled_date', inst.scheduled_date,
          'time_slot', inst.time_slot,
          'status', inst.status
        ) ORDER BY inst.scheduled_date ASC
      )
      FROM public.installations inst
      WHERE inst.order_id = o.id
    ), '[]'::jsonb),
    'invoices', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'invoice_number', inv.invoice_number,
          'total', inv.total,
          'amount_paid', inv.amount_paid,
          'status', inv.status
        )
      )
      FROM public.invoices inv
      WHERE inv.order_id = o.id
    ), '[]'::jsonb)
  )
  FROM public.orders o
  JOIN public.customers c ON c.id = o.customer_id
  WHERE o.public_token = _token;
$$;

-- 4. Customer note submission RPC
CREATE OR REPLACE FUNCTION public.send_customer_portal_note(_token uuid, _note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_order record;
BEGIN
  SELECT id, order_number INTO v_order FROM public.orders WHERE public_token = _token;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF length(trim(coalesce(_note, ''))) < 2 THEN
    RAISE EXCEPTION 'Message is too short';
  END IF;

  INSERT INTO public.notifications (title, message, type, link)
  VALUES (
    'Customer note for ' || v_order.order_number,
    trim(_note),
    'order',
    '/orders/' || v_order.id
  );

  RETURN true;
END;
$$;

-- 5. Trigger: Order status change notifications
CREATE OR REPLACE FUNCTION public.on_order_status_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.notifications (title, message, type, link)
    VALUES (
      'Order ' || NEW.order_number || ' updated',
      'Status changed from ' || OLD.status || ' to ' || NEW.status,
      'order',
      '/orders/' || NEW.id
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_status_notify ON public.orders;
CREATE TRIGGER trg_order_status_notify
  AFTER UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.on_order_status_notify();

REVOKE ALL ON FUNCTION public.get_public_order_status(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.send_customer_portal_note(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_order_status(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.send_customer_portal_note(uuid, text) TO anon, authenticated, service_role;

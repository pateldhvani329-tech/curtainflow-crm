-- Phase 8: Smart Invoicing & Payment Automation

-- 1. Add invoice_type to invoices (deposit, balance, full)
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS invoice_type text DEFAULT 'full' CHECK (invoice_type IN ('deposit', 'balance', 'full'));

-- 2. RPC to generate Deposit / Balance / Full invoice from an Order
CREATE OR REPLACE FUNCTION public.create_order_invoice(
  _order_id uuid,
  _type text DEFAULT 'full',
  _percent numeric DEFAULT 50
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_order record;
  v_invoiced_total numeric(12,2) := 0;
  v_subtotal numeric(12,2);
  v_tax numeric(12,2);
  v_total numeric(12,2);
  v_new_inv_id uuid;
  v_notes text;
BEGIN
  -- Fetch order details
  SELECT id, order_number, customer_id, subtotal, tax_amount, total
  INTO v_order
  FROM public.orders
  WHERE id = _order_id;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  -- Calculate already invoiced amount for this order
  SELECT COALESCE(SUM(total), 0)
  INTO v_invoiced_total
  FROM public.invoices
  WHERE order_id = _order_id;

  IF _type = 'deposit' THEN
    IF v_invoiced_total > 0 THEN
      RAISE EXCEPTION 'An invoice has already been issued for this order.';
    END IF;
    v_total := round((v_order.total * (_percent / 100.0)), 2);
    v_subtotal := round((v_total / 1.10), 2);
    v_tax := v_total - v_subtotal;
    v_notes := _percent || '% Deposit for Order ' || v_order.order_number;

  ELSIF _type = 'balance' THEN
    IF v_invoiced_total >= v_order.total THEN
      RAISE EXCEPTION 'Order is already fully invoiced ($%)', v_order.total;
    END IF;
    v_total := v_order.total - v_invoiced_total;
    v_subtotal := round((v_total / 1.10), 2);
    v_tax := v_total - v_subtotal;
    v_notes := 'Final Balance for Order ' || v_order.order_number;

  ELSE -- 'full'
    IF v_invoiced_total > 0 THEN
      RAISE EXCEPTION 'Invoices already exist for this order. Use balance invoice instead.';
    END IF;
    v_subtotal := v_order.subtotal;
    v_tax := v_order.tax_amount;
    v_total := v_order.total;
    v_notes := 'Full Tax Invoice for Order ' || v_order.order_number;
  END IF;

  -- Insert invoice
  INSERT INTO public.invoices (
    customer_id,
    order_id,
    invoice_type,
    issue_date,
    due_date,
    subtotal,
    tax_amount,
    total,
    amount_paid,
    status,
    notes
  )
  VALUES (
    v_order.customer_id,
    v_order.id,
    _type,
    current_date,
    current_date + 14,
    v_subtotal,
    v_tax,
    v_total,
    0,
    'unpaid',
    v_notes
  )
  RETURNING id INTO v_new_inv_id;

  -- Create audit notification
  INSERT INTO public.notifications (title, message, type, link)
  VALUES (
    'Invoice created for ' || v_order.order_number,
    initcap(_type) || ' invoice of $' || v_total || ' issued',
    'payment',
    '/invoices/' || v_new_inv_id
  );

  RETURN v_new_inv_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_order_invoice(uuid, text, numeric) TO authenticated, service_role;

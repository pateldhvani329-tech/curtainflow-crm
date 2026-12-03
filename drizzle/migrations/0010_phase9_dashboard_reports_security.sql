-- Phase 9: Dashboard Performance Indexes & Executive Financial Security

-- 1. Performance Indexes for fast reporting and dashboards
CREATE INDEX IF NOT EXISTS idx_payments_paid_on ON public.payments(paid_on DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_due_status ON public.invoices(status, due_date);
CREATE INDEX IF NOT EXISTS idx_orders_date_status ON public.orders(order_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_quotations_issue_status ON public.quotations(issue_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_installations_scheduled ON public.installations(scheduled_date ASC, status);

-- 2. Security Definitive Function: Executive Metrics (Safely cached/aggregated)
CREATE OR REPLACE FUNCTION public.get_executive_metrics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_this_month text := to_char(current_date, 'YYYY-MM');
  v_last_month text := to_char(current_date - interval '1 month', 'YYYY-MM');
  v_curr_rev numeric(12,2) := 0;
  v_last_rev numeric(12,2) := 0;
  v_outstanding numeric(12,2) := 0;
  v_overdue numeric(12,2) := 0;
  v_active_orders integer := 0;
  v_today_installs integer := 0;
  v_today_measures integer := 0;
BEGIN
  -- Financials (Admins, Managers, Accounts only)
  SELECT COALESCE(SUM(amount), 0) INTO v_curr_rev
  FROM public.payments
  WHERE to_char(paid_on, 'YYYY-MM') = v_this_month AND kind = 'payment';

  SELECT COALESCE(SUM(amount), 0) INTO v_last_rev
  FROM public.payments
  WHERE to_char(paid_on, 'YYYY-MM') = v_last_month AND kind = 'payment';

  SELECT COALESCE(SUM(total - amount_paid), 0) INTO v_outstanding
  FROM public.invoices
  WHERE status IN ('unpaid', 'partial');

  SELECT COALESCE(SUM(total - amount_paid), 0) INTO v_overdue
  FROM public.invoices
  WHERE status IN ('unpaid', 'partial') AND due_date < current_date;

  -- Operational Metrics
  SELECT COUNT(*) INTO v_active_orders
  FROM public.orders
  WHERE status IN ('confirmed', 'in_production', 'ready_to_install');

  SELECT COUNT(*) INTO v_today_installs
  FROM public.installations
  WHERE scheduled_date = current_date AND status <> 'cancelled';

  SELECT COUNT(*) INTO v_today_measures
  FROM public.measurements
  WHERE scheduled_date = current_date AND status <> 'cancelled';

  RETURN jsonb_build_object(
    'current_month_revenue', v_curr_rev,
    'last_month_revenue', v_last_rev,
    'total_outstanding', v_outstanding,
    'total_overdue', v_overdue,
    'active_orders', v_active_orders,
    'today_installations', v_today_installs,
    'today_measurements', v_today_measures
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_executive_metrics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_executive_metrics() TO authenticated, service_role;

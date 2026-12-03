-- Phase 6: Installation & Delivery tracking, customer sign-off & status triggers

ALTER TABLE public.installations
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS completion_notes text,
  ADD COLUMN IF NOT EXISTS customer_signature text,
  ADD COLUMN IF NOT EXISTS items_installed jsonb DEFAULT '[]'::jsonb;

-- Trigger: auto-fill installation address from customer if left empty
CREATE OR REPLACE FUNCTION public.prepare_installation_address()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cust_address text;
BEGIN
  IF NEW.address IS NULL OR trim(NEW.address) = '' THEN
    SELECT COALESCE(c.address || ', ' || COALESCE(c.suburb, '') || ' ' || COALESCE(c.state, '') || ' ' || COALESCE(c.postcode, ''), c.address)
    INTO v_cust_address
    FROM public.orders o
    JOIN public.customers c ON c.id = o.customer_id
    WHERE o.id = NEW.order_id;
    
    NEW.address := v_cust_address;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_installations_prepare_address ON public.installations;
CREATE TRIGGER trg_installations_prepare_address
  BEFORE INSERT ON public.installations
  FOR EACH ROW EXECUTE FUNCTION public.prepare_installation_address();

-- Trigger: when an installation is completed, update order status to 'installed' if all installs are done
CREATE OR REPLACE FUNCTION public.on_installation_status_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_remaining_count integer;
BEGIN
  IF NEW.status = 'completed' AND (OLD.status IS DISTINCT FROM 'completed') THEN
    IF NEW.completed_at IS NULL THEN
      NEW.completed_at := now();
    END IF;

    -- Check if all installations for this order are completed
    SELECT COUNT(*) INTO v_remaining_count
    FROM public.installations
    WHERE order_id = NEW.order_id AND id <> NEW.id AND status <> 'completed' AND status <> 'cancelled';

    IF v_remaining_count = 0 THEN
      UPDATE public.orders
      SET status = 'installed'
      WHERE id = NEW.order_id AND status IN ('confirmed', 'in_production', 'ready_to_install');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_installation_status_change ON public.installations;
CREATE TRIGGER trg_installation_status_change
  BEFORE UPDATE ON public.installations
  FOR EACH ROW EXECUTE FUNCTION public.on_installation_status_change();

-- RPC to atomically complete installation with signature
CREATE OR REPLACE FUNCTION public.complete_installation(
  _installation_id uuid,
  _notes text DEFAULT NULL,
  _signature text DEFAULT NULL,
  _items jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rec record;
BEGIN
  UPDATE public.installations
  SET status = 'completed',
      completion_notes = _notes,
      customer_signature = _signature,
      items_installed = _items,
      completed_at = now()
  WHERE id = _installation_id
  RETURNING * INTO v_rec;

  RETURN to_jsonb(v_rec);
END;
$$;

GRANT EXECUTE ON FUNCTION public.complete_installation(uuid, text, text, jsonb) TO authenticated, service_role;

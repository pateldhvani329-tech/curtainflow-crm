-- Phase 5: Production Management Enhancements

ALTER TABLE public.production_jobs
  ADD COLUMN IF NOT EXISTS order_item_id uuid REFERENCES public.order_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stage_updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

-- 1. Function to auto-advance order status when all production jobs are 'ready'
CREATE OR REPLACE FUNCTION public.sync_order_on_production_ready()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_status text;
  v_remaining_jobs integer;
  v_order_number text;
BEGIN
  -- Only trigger when stage changes to 'ready'
  IF NEW.stage = 'ready' AND (OLD.stage IS NULL OR OLD.stage <> 'ready') THEN
    NEW.completed_at := now();
    NEW.stage_updated_at := now();
    
    -- Check order's current status
    SELECT status, order_number INTO v_order_status, v_order_number
    FROM public.orders
    WHERE id = NEW.order_id;
    
    -- Count unfinished jobs for this order
    SELECT count(*) INTO v_remaining_jobs
    FROM public.production_jobs
    WHERE order_id = NEW.order_id
      AND id <> NEW.id
      AND stage <> 'ready';
      
    -- If all jobs are now ready, advance order to ready_to_install
    IF v_remaining_jobs = 0 AND v_order_status IN ('confirmed', 'in_production') THEN
      UPDATE public.orders
      SET status = 'ready_to_install'
      WHERE id = NEW.order_id;
      
      INSERT INTO public.order_status_history (order_id, status, notes)
      VALUES (NEW.order_id, 'ready_to_install', 'All workroom production jobs completed and marked ready.');

      -- Notify staff
      INSERT INTO public.notifications (user_id, title, message, link)
      SELECT p.id,
             'Order Ready to Install: ' || v_order_number,
             'All production items for order ' || v_order_number || ' are complete and ready for delivery/installation.',
             '/orders/' || NEW.order_id::text
      FROM public.profiles p
      WHERE public.has_any_role(p.id, '{admin,manager,installer}'::public.app_role[]);
    END IF;
  ELSIF NEW.stage <> OLD.stage THEN
    NEW.stage_updated_at := now();
    IF NEW.stage <> 'ready' THEN
      NEW.completed_at := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_production_job_stage_sync ON public.production_jobs;
CREATE TRIGGER trg_production_job_stage_sync
  BEFORE UPDATE ON public.production_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_order_on_production_ready();

-- 2. RPC to auto-generate production jobs from order items
CREATE OR REPLACE FUNCTION public.create_order_production_jobs(_order_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item record;
  v_count integer := 0;
  v_order_status text;
BEGIN
  IF auth.uid() IS NOT NULL
   AND NOT public.has_any_role(
     auth.uid(),
     '{admin,manager,production,sales}'::public.app_role[]
   )
THEN
  RAISE EXCEPTION 'Not authorized to create production jobs';
END IF;

  -- Create a job for each order item if not already created
  FOR v_item IN (
    SELECT oi.*
    FROM public.order_items oi
    WHERE oi.order_id = _order_id
      AND NOT EXISTS (
        SELECT 1 FROM public.production_jobs pj 
        WHERE pj.order_id = _order_id AND pj.order_item_id = oi.id
      )
  ) LOOP
    INSERT INTO public.production_jobs (
      order_id,
      order_item_id,
      title,
      stage,
      priority,
      notes
    ) VALUES (
      _order_id,
      v_item.id,
      COALESCE(v_item.room || ' - ', '') || v_item.description,
      'fabric_ordered',
      'medium',
      'Measurements: ' || v_item.width_mm || 'mm W x ' || v_item.drop_mm || 'mm D' || 
      CASE WHEN v_item.fullness IS NOT NULL THEN ' (Fullness: ' || v_item.fullness || 'x)' ELSE '' END
    );
    v_count := v_count + 1;
  END LOOP;

  -- Update order status to in_production if currently confirmed
  IF v_count > 0 AND v_order_status = 'confirmed' THEN
    UPDATE public.orders SET status = 'in_production' WHERE id = _order_id;
    INSERT INTO public.order_status_history (order_id, status, notes)
    VALUES (_order_id, 'in_production', 'Workroom production jobs generated.');
  END IF;

  RETURN v_count;
END;
$$;

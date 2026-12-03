CREATE UNIQUE INDEX orders_one_per_quotation ON public.orders(quotation_id) WHERE quotation_id IS NOT NULL;

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  description text NOT NULL,
  room text,
  pricing_method text NOT NULL,
  width_mm integer NOT NULL DEFAULT 0,
  drop_mm integer NOT NULL DEFAULT 0,
  fullness numeric NOT NULL DEFAULT 1,
  quantity integer NOT NULL DEFAULT 1,
  unit_price numeric NOT NULL DEFAULT 0,
  line_total numeric NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.order_items TO authenticated;
GRANT ALL ON public.order_items TO service_role;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can view order items" ON public.order_items FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE INDEX order_items_order ON public.order_items(order_id);

-- જૂના ઓર્ડર્સ માટે ક્વોટેશન આઇટમ્સ કોપી કરી લેવી
INSERT INTO public.order_items(order_id,product_id,description,room,pricing_method,width_mm,drop_mm,fullness,quantity,unit_price,line_total,sort_order)
SELECT o.id,i.product_id,i.description,i.room,i.pricing_method,i.width_mm,i.drop_mm,i.fullness,i.quantity,i.unit_price,i.line_total,i.sort_order
FROM public.orders o JOIN public.quotation_items i ON i.quotation_id=o.quotation_id;

-- ઓર્ડર બનતા પહેલા ક્વોટની વિગતો અને વેલિડિટી ચકાસવા માટેનો ટ્રિગર
CREATE FUNCTION public.prepare_quoted_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.quotations%ROWTYPE;
BEGIN
  IF NEW.quotation_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO q FROM public.quotations WHERE id=NEW.quotation_id FOR UPDATE;
  IF q.status <> 'accepted' THEN RAISE EXCEPTION 'Accept the quotation before creating its order'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.quotation_items WHERE quotation_id=q.id) THEN RAISE EXCEPTION 'Add at least one quote line before creating an order'; END IF;
  NEW.customer_id:=q.customer_id;
  NEW.subtotal:=q.subtotal-q.discount_amount;
  NEW.tax_amount:=q.tax_amount;
  NEW.total:=q.total;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.prepare_quoted_order() FROM PUBLIC;
CREATE TRIGGER orders_prepare_quote BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.prepare_quoted_order();

-- ઓર્ડર બન્યા પછી ઓર્ડર આઇટમ્સનું સ્નેપશોટ લેવા માટેનો ટ્રિગર
CREATE FUNCTION public.snapshot_order_items() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.order_items(order_id,product_id,description,room,pricing_method,width_mm,drop_mm,fullness,quantity,unit_price,line_total,sort_order)
  SELECT NEW.id,product_id,description,room,pricing_method,width_mm,drop_mm,fullness,quantity,unit_price,line_total,sort_order
  FROM public.quotation_items WHERE quotation_id=NEW.quotation_id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.snapshot_order_items() FROM PUBLIC;
CREATE TRIGGER orders_snapshot_items AFTER INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.snapshot_order_items();

-- ક્વોટ સ્વીકારાય ત્યારે ઓર્ડર જનરેટ કરતું ફંક્શન
CREATE OR REPLACE FUNCTION public.ensure_quote_order(_quote uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.quotations%ROWTYPE; oid uuid; num text;
BEGIN
  SELECT * INTO q FROM public.quotations WHERE id=_quote FOR UPDATE;
  IF q.id IS NULL OR q.status <> 'accepted' THEN RAISE EXCEPTION 'An accepted quotation is required'; END IF;
  SELECT id INTO oid FROM public.orders WHERE quotation_id=q.id;

IF oid IS NOT NULL THEN
  PERFORM public.create_order_production_jobs(oid);
  RETURN oid;
END IF;
  IF NOT EXISTS(SELECT 1 FROM public.quotation_items WHERE quotation_id=q.id) THEN RAISE EXCEPTION 'Add at least one quote line before creating an order'; END IF;
  INSERT INTO public.orders(customer_id,quotation_id,status,expected_date,subtotal,tax_amount,total,notes)
  VALUES(q.customer_id,q.id,'confirmed',CURRENT_DATE+21,q.subtotal-q.discount_amount,q.tax_amount,q.total,q.notes)
  RETURNING id,order_number INTO oid,num;
  
  PERFORM public.create_order_production_jobs(oid);
REVOKE ALL ON FUNCTION public.ensure_quote_order(uuid) FROM PUBLIC,anon,authenticated;

-- ક્વોટેશન સ્ટેટસ accepted થાય ત્યારે ઓટોમેટિક ઓર્ડર બનવાનો ટ્રિગર
CREATE FUNCTION public.order_on_quote_acceptance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.status='accepted' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'accepted') THEN
    PERFORM public.ensure_quote_order(NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.order_on_quote_acceptance() FROM PUBLIC;
CREATE TRIGGER quotations_create_order AFTER INSERT OR UPDATE OF status ON public.quotations FOR EACH ROW EXECUTE FUNCTION public.order_on_quote_acceptance();

-- સ્ટાફ મેન્યુઅલી Convert to order બટન દબાવે ત્યારે ચાલતું એટોમિક ફંક્શન
CREATE FUNCTION public.convert_quote_to_order(_quote uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.quotations%ROWTYPE;
BEGIN
  IF NOT public.has_any_role(auth.uid(),ARRAY['admin','manager','sales']::public.app_role[]) THEN
    RAISE EXCEPTION 'You do not have permission to accept quotations';
  END IF;
  SELECT * INTO q FROM public.quotations WHERE id=_quote FOR UPDATE;
  IF q.id IS NULL THEN RAISE EXCEPTION 'Quotation not found'; END IF;
  IF q.status IN ('declined','expired') OR (q.status <> 'accepted' AND q.valid_until<CURRENT_DATE) THEN
    RAISE EXCEPTION 'Revise this declined or expired quotation before converting';
  END IF;
  IF q.status <> 'accepted' THEN UPDATE public.quotations SET status='accepted' WHERE id=q.id; END IF;
  RETURN public.ensure_quote_order(q.id);
END $$;
REVOKE ALL ON FUNCTION public.convert_quote_to_order(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.convert_quote_to_order(uuid) TO authenticated;

-- ગ્રાહક લિંક પરથી સાઇન કરીને અપ્રૂવ કરે ત્યારે ઓર્ડર બનવા માટેનું ફંક્શન
CREATE OR REPLACE FUNCTION public.respond_public_quote(_token uuid,_accept boolean,_name text,_signature text,_note text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q record;
BEGIN
  SELECT id,quote_number,status,valid_until INTO q FROM public.quotations WHERE public_token=_token FOR UPDATE;
  IF q.id IS NULL THEN RAISE EXCEPTION 'Quote not found'; END IF;
  IF q.status IN ('accepted','declined') THEN RAISE EXCEPTION 'This quote has already been answered'; END IF;
  IF q.status='expired' OR q.valid_until<CURRENT_DATE THEN RAISE EXCEPTION 'This quote has expired. Please contact us for an updated quote'; END IF;
  IF _accept IS NULL THEN RAISE EXCEPTION 'Choose accept or decline'; END IF;
  IF length(coalesce(_note,''))>1000 THEN RAISE EXCEPTION 'Note is too long'; END IF;
  IF _accept THEN
    IF length(trim(coalesce(_name,'')))<2 OR length(_name)>120 THEN RAISE EXCEPTION 'Please type your full name'; END IF;
    IF coalesce(_signature,'') !~ '^data:image/png;base64,' OR length(_signature)>400000 THEN RAISE EXCEPTION 'Please sign the quote'; END IF;
    UPDATE public.quotations SET status='accepted',approved_at=now(),approved_name=trim(_name),signature=_signature,customer_response_note=nullif(trim(coalesce(_note,'')),'') WHERE id=q.id;
    INSERT INTO public.notifications(title,message,type,link) VALUES('Quote '||q.quote_number||' approved',trim(_name)||' signed and approved the quote online','quote','/quotations/'||q.id);
    RETURN 'accepted';
  ELSE
    UPDATE public.quotations SET status='declined',customer_response_note=nullif(trim(coalesce(_note,'')),'') WHERE id=q.id;
    INSERT INTO public.notifications(title,message,type,link) VALUES('Quote '||q.quote_number||' declined',coalesce(nullif(trim(coalesce(_note,'')),''),'Customer declined the quote online'),'quote','/quotations/'||q.id);
    RETURN 'declined';
  END IF;
END $$;

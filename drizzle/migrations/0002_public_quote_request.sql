CREATE OR REPLACE FUNCTION public.submit_quote_request(
  _full_name text,
  _email text,
  _phone text,
  _postcode text,
  _product_interest text,
  _details text,
  _consent boolean
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer uuid;
  v_number text;
  v_email text := nullif(lower(trim(coalesce(_email, ''))), '');
  v_phone text := nullif(trim(coalesce(_phone, '')), '');
BEGIN
  IF NOT coalesce(_consent, false) THEN
    RAISE EXCEPTION 'Please accept the privacy policy';
  END IF;
  IF length(trim(coalesce(_full_name, ''))) < 2 OR length(_full_name) > 120 THEN
    RAISE EXCEPTION 'Please enter your name';
  END IF;
  IF v_email IS NULL AND v_phone IS NULL THEN
    RAISE EXCEPTION 'Please enter an email or phone number';
  END IF;
  IF v_email IS NOT NULL AND (length(v_email) > 255 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'Please enter a valid email';
  END IF;
  IF length(coalesce(v_phone, '')) > 30 OR length(coalesce(_postcode, '')) > 10
     OR length(coalesce(_product_interest, '')) > 300 OR length(coalesce(_details, '')) > 2000 THEN
    RAISE EXCEPTION 'Input is too long';
  END IF;

  IF v_email IS NOT NULL THEN
    SELECT id INTO v_customer FROM public.customers WHERE lower(email) = v_email ORDER BY created_at LIMIT 1;
  END IF;

  IF v_customer IS NULL THEN
    INSERT INTO public.customers (full_name, email, phone, postcode, customer_type, notes, created_by)
    VALUES (trim(_full_name), v_email, v_phone, nullif(trim(coalesce(_postcode, '')), ''), 'residential',
            'Created from the online quote form', NULL)
    RETURNING id INTO v_customer;
  END IF;

  INSERT INTO public.enquiries (customer_id, source, product_interest, status, priority, follow_up_date, notes)
  VALUES (v_customer, 'website', nullif(trim(coalesce(_product_interest, '')), ''), 'new', 'medium',
          current_date + 1, nullif(trim(coalesce(_details, '')), ''))
  RETURNING enquiry_number INTO v_number;

  RETURN v_number;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_quote_request(text, text, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_quote_request(text, text, text, text, text, text, boolean) TO anon, authenticated, service_role;
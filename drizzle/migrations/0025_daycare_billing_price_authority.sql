CREATE OR REPLACE FUNCTION public.daycare_is_billing_admin(_hospital_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND _hospital_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles
     WHERE user_id = auth.uid() AND hospital_id = _hospital_id AND role = 'hospital_admin')
$$;
REVOKE ALL ON FUNCTION public.daycare_is_billing_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daycare_is_billing_admin(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.daycare_bills_guard_client_write()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  NEW.tax := GREATEST(COALESCE(NEW.tax, 0), 0);
  IF TG_OP = 'INSERT' THEN
    NEW.payment_status := 'Pending'; NEW.amount_paid := 0; NEW.payments := '[]'::jsonb;
    NEW.payment_mode := NULL; NEW.collected_by := NULL; NEW.collected_by_name := NULL; NEW.collected_at := NULL;
    NEW.subtotal := 0; NEW.grand_total := 0; NEW.discount := 0;
    RETURN NEW;
  END IF;
  IF OLD.payment_status = 'Paid' THEN RAISE EXCEPTION 'Paid bills cannot be edited'; END IF;
  NEW.discount := GREATEST(COALESCE(NEW.discount, 0), 0);
  IF NEW.discount IS DISTINCT FROM COALESCE(OLD.discount, 0)
     AND NOT public.daycare_is_billing_admin(OLD.hospital_id) THEN
    RAISE EXCEPTION 'Only a hospital administrator can change a Day Care discount' USING ERRCODE = '42501';
  END IF;
  IF NEW.discount > COALESCE(OLD.subtotal, 0) THEN
    RAISE EXCEPTION 'Discount cannot exceed the bill subtotal' USING ERRCODE = '22023';
  END IF;
  NEW.payment_status := OLD.payment_status; NEW.amount_paid := OLD.amount_paid; NEW.payments := OLD.payments;
  NEW.payment_mode := OLD.payment_mode; NEW.collected_by := OLD.collected_by;
  NEW.collected_by_name := OLD.collected_by_name; NEW.collected_at := OLD.collected_at;
  NEW.hospital_id := OLD.hospital_id; NEW.session_id := OLD.session_id;
  NEW.subtotal := OLD.subtotal;
  NEW.grand_total := GREATEST(0, ROUND(OLD.subtotal - NEW.discount + NEW.tax, 2));
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.daycare_bill_items_guard_client_write()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE _status text; _bid uuid := COALESCE(NEW.bill_id, OLD.bill_id);
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN COALESCE(NEW, OLD); END IF;
  SELECT payment_status INTO _status FROM public.daycare_bills WHERE id = _bid;
  IF _status = 'Paid' THEN RAISE EXCEPTION 'Paid bills cannot be edited'; END IF;
  IF TG_OP = 'DELETE' THEN
    IF NOT public.daycare_is_billing_admin(OLD.hospital_id) THEN
      RAISE EXCEPTION 'Only a hospital administrator can remove Day Care bill items' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  NEW.qty := GREATEST(COALESCE(NEW.qty, 0), 0);
  NEW.unit_price := GREATEST(COALESCE(NEW.unit_price, 0), 0);
  IF TG_OP = 'UPDATE' THEN
    NEW.bill_id := OLD.bill_id; NEW.hospital_id := OLD.hospital_id;
    IF (NEW.qty IS DISTINCT FROM OLD.qty OR NEW.unit_price IS DISTINCT FROM OLD.unit_price)
       AND NOT public.daycare_is_billing_admin(OLD.hospital_id) THEN
      RAISE EXCEPTION 'Only a hospital administrator can change Day Care item prices' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.total := ROUND(NEW.qty * NEW.unit_price, 2);
  RETURN NEW;
END $$;
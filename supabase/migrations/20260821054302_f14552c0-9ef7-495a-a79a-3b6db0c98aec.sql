CREATE OR REPLACE FUNCTION public.recalc_daycare_bill(_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _bill public.daycare_bills%ROWTYPE;
  _subtotal numeric := 0;
BEGIN
  SELECT * INTO _bill FROM public.daycare_bills WHERE session_id = _session_id LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT COALESCE(SUM(total), 0) INTO _subtotal
    FROM public.daycare_case_items
    WHERE session_id = _session_id AND item_type <> 'investigation';

  DELETE FROM public.daycare_bill_items WHERE bill_id = _bill.id;

  INSERT INTO public.daycare_bill_items (hospital_id, bill_id, description, category, qty, unit_price, total)
  SELECT ci.hospital_id, _bill.id, ci.name,
         CASE ci.item_type
           WHEN 'procedure' THEN 'Treatment'
           WHEN 'medicine' THEN 'Medicine'
           ELSE 'Consumable' END,
         ci.qty, ci.unit_price, ci.total
  FROM public.daycare_case_items ci
  WHERE ci.session_id = _session_id AND ci.qty > 0 AND ci.item_type <> 'investigation';

  UPDATE public.daycare_bills
     SET subtotal = _subtotal,
         grand_total = GREATEST(0, _subtotal - COALESCE(discount, 0) + COALESCE(tax, 0))
   WHERE id = _bill.id;
END;
$$;

-- Lab charges belong to Diagnostics: zero them out on the Day Care case items
UPDATE public.daycare_case_items
   SET unit_price = 0, total = 0
 WHERE item_type = 'investigation' AND (unit_price <> 0 OR total <> 0);

-- Remove any lab lines already copied into existing Day Care bills and recompute
DELETE FROM public.daycare_bill_items WHERE category = 'Investigation';

DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT session_id FROM public.daycare_bills LOOP
    PERFORM public.recalc_daycare_bill(r.session_id);
  END LOOP;
END
$do$;
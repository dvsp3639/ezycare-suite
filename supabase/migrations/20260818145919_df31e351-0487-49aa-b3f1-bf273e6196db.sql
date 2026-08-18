
ALTER TABLE public.daycare_case_items
  ADD COLUMN IF NOT EXISTS medicine_id uuid,
  ADD COLUMN IF NOT EXISTS issued_qty numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS returned_qty numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS wasted_qty numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS administered_at timestamptz,
  ADD COLUMN IF NOT EXISTS administered_by uuid,
  ADD COLUMN IF NOT EXISTS administered_by_name text DEFAULT '';

CREATE TABLE IF NOT EXISTS public.daycare_medicine_txns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.daycare_sessions(id) ON DELETE CASCADE,
  case_item_id uuid,
  medicine_id uuid,
  medicine_name text NOT NULL,
  txn_type text NOT NULL CHECK (txn_type IN ('issue','return','wastage','exchange_out','exchange_in')),
  qty numeric NOT NULL,
  unit_price numeric NOT NULL DEFAULT 0,
  amount numeric NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  staff_id uuid,
  staff_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.daycare_medicine_txns TO authenticated;
GRANT ALL ON public.daycare_medicine_txns TO service_role;
ALTER TABLE public.daycare_medicine_txns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dc_med_txns_select" ON public.daycare_medicine_txns;
CREATE POLICY "dc_med_txns_select" ON public.daycare_medicine_txns
  FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()));

DROP POLICY IF EXISTS "dc_med_txns_insert" ON public.daycare_medicine_txns;
CREATE POLICY "dc_med_txns_insert" ON public.daycare_medicine_txns
  FOR INSERT TO authenticated
  WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));

CREATE INDEX IF NOT EXISTS idx_dc_med_txns_session ON public.daycare_medicine_txns(session_id);

-- Recompute the Day Care bill (if any) from the current case items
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
    FROM public.daycare_case_items WHERE session_id = _session_id;

  DELETE FROM public.daycare_bill_items WHERE bill_id = _bill.id;

  INSERT INTO public.daycare_bill_items (hospital_id, bill_id, description, category, qty, unit_price, total)
  SELECT ci.hospital_id, _bill.id, ci.name,
         CASE ci.item_type
           WHEN 'procedure' THEN 'Treatment'
           WHEN 'medicine' THEN 'Medicine'
           WHEN 'investigation' THEN 'Investigation'
           ELSE 'Consumable' END,
         ci.qty, ci.unit_price, ci.total
  FROM public.daycare_case_items ci
  WHERE ci.session_id = _session_id AND ci.qty > 0;

  UPDATE public.daycare_bills
     SET subtotal = _subtotal,
         grand_total = GREATEST(0, _subtotal - COALESCE(discount, 0) + COALESCE(tax, 0))
   WHERE id = _bill.id;
END;
$$;

-- Issue / administer a medicine: deducts stock atomically
CREATE OR REPLACE FUNCTION public.daycare_issue_medicine(
  _session_id uuid,
  _medicine_id uuid,
  _qty numeric,
  _unit_price numeric DEFAULT NULL,
  _reference text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _hid uuid := public.get_user_hospital_id(auth.uid());
  _med public.medicines%ROWTYPE;
  _price numeric;
  _item public.daycare_case_items%ROWTYPE;
  _staff text := '';
BEGIN
  IF _hid IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  IF COALESCE(_qty, 0) <= 0 THEN RAISE EXCEPTION 'Quantity must be greater than zero'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.daycare_sessions WHERE id = _session_id AND hospital_id = _hid) THEN
    RAISE EXCEPTION 'Day Care case not found for this hospital';
  END IF;

  SELECT * INTO _med FROM public.medicines
    WHERE id = _medicine_id AND hospital_id = _hid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Medicine not found in inventory'; END IF;
  IF COALESCE(_med.stock, 0) < _qty THEN
    RAISE EXCEPTION 'Only % unit(s) of % available in stock', COALESCE(_med.stock,0), _med.name;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.daycare_case_items
     WHERE session_id = _session_id AND item_type = 'medicine' AND medicine_id = _medicine_id AND qty > 0
  ) THEN
    RAISE EXCEPTION '% is already added to this case. Return or exchange it instead.', _med.name;
  END IF;

  _price := COALESCE(_unit_price, _med.selling_price, _med.mrp, 0);
  SELECT COALESCE(full_name, '') INTO _staff FROM public.profiles WHERE user_id = auth.uid();

  UPDATE public.medicines SET stock = stock - _qty, updated_at = now() WHERE id = _med.id;

  INSERT INTO public.daycare_case_items (
    hospital_id, session_id, item_type, ref_id, medicine_id, name,
    qty, unit_price, total, status, issued_qty,
    administered_at, administered_by, administered_by_name
  ) VALUES (
    _hid, _session_id, 'medicine', _med.id, _med.id, _med.name,
    _qty, _price, _qty * _price, 'Administered', _qty,
    now(), auth.uid(), COALESCE(_staff, '')
  ) RETURNING * INTO _item;

  INSERT INTO public.daycare_medicine_txns (
    hospital_id, session_id, case_item_id, medicine_id, medicine_name,
    txn_type, qty, unit_price, amount, reason, reference, staff_id, staff_name
  ) VALUES (
    _hid, _session_id, _item.id, _med.id, _med.name,
    'issue', _qty, _price, _qty * _price, 'Administered', COALESCE(_reference,''), auth.uid(), COALESCE(_staff,'')
  );

  PERFORM public.recalc_daycare_bill(_session_id);
  RETURN jsonb_build_object('case_item_id', _item.id, 'stock_left', COALESCE(_med.stock,0) - _qty);
END;
$$;

-- Return (usable) or waste (damaged/expired) part of an issued medicine
CREATE OR REPLACE FUNCTION public.daycare_return_medicine(
  _case_item_id uuid,
  _qty numeric,
  _condition text DEFAULT 'usable',
  _reason text DEFAULT '',
  _reference text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _hid uuid := public.get_user_hospital_id(auth.uid());
  _item public.daycare_case_items%ROWTYPE;
  _remaining numeric;
  _staff text := '';
  _ref text;
BEGIN
  IF _hid IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  IF COALESCE(_qty, 0) <= 0 THEN RAISE EXCEPTION 'Quantity must be greater than zero'; END IF;
  IF _condition NOT IN ('usable','damaged') THEN RAISE EXCEPTION 'Invalid return condition'; END IF;

  SELECT * INTO _item FROM public.daycare_case_items
    WHERE id = _case_item_id AND hospital_id = _hid AND item_type = 'medicine' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Medicine entry not found in this case'; END IF;

  _remaining := COALESCE(_item.qty, 0);
  IF _qty > _remaining THEN
    RAISE EXCEPTION 'Only % unit(s) of % can be returned', _remaining, _item.name;
  END IF;

  SELECT COALESCE(full_name, '') INTO _staff FROM public.profiles WHERE user_id = auth.uid();
  _ref := COALESCE(NULLIF(_reference,''), 'DCR-' || to_char(now(),'YYYYMMDDHH24MISS'));

  IF _condition = 'usable' AND _item.medicine_id IS NOT NULL THEN
    UPDATE public.medicines SET stock = COALESCE(stock,0) + _qty, updated_at = now()
      WHERE id = _item.medicine_id AND hospital_id = _hid;
  END IF;

  UPDATE public.daycare_case_items
     SET qty = _remaining - _qty,
         total = (_remaining - _qty) * COALESCE(unit_price, 0),
         returned_qty = COALESCE(returned_qty,0) + CASE WHEN _condition = 'usable' THEN _qty ELSE 0 END,
         wasted_qty   = COALESCE(wasted_qty,0)   + CASE WHEN _condition = 'damaged' THEN _qty ELSE 0 END,
         updated_at = now()
   WHERE id = _item.id;

  INSERT INTO public.daycare_medicine_txns (
    hospital_id, session_id, case_item_id, medicine_id, medicine_name,
    txn_type, qty, unit_price, amount, reason, reference, staff_id, staff_name
  ) VALUES (
    _hid, _item.session_id, _item.id, _item.medicine_id, _item.name,
    CASE WHEN _condition = 'usable' THEN 'return' ELSE 'wastage' END,
    _qty, COALESCE(_item.unit_price,0), _qty * COALESCE(_item.unit_price,0),
    COALESCE(_reason,''), _ref, auth.uid(), COALESCE(_staff,'')
  );

  DELETE FROM public.daycare_case_items WHERE id = _item.id AND qty <= 0;

  PERFORM public.recalc_daycare_bill(_item.session_id);
  RETURN jsonb_build_object('reference', _ref, 'remaining_qty', _remaining - _qty);
END;
$$;

-- Exchange: return the original (usable or wastage) and issue a replacement
CREATE OR REPLACE FUNCTION public.daycare_exchange_medicine(
  _case_item_id uuid,
  _qty numeric,
  _new_medicine_id uuid,
  _condition text DEFAULT 'usable',
  _reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _hid uuid := public.get_user_hospital_id(auth.uid());
  _item public.daycare_case_items%ROWTYPE;
  _ref text := 'DCX-' || to_char(now(),'YYYYMMDDHH24MISS');
  _out jsonb;
  _in jsonb;
BEGIN
  IF _hid IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;

  SELECT * INTO _item FROM public.daycare_case_items
    WHERE id = _case_item_id AND hospital_id = _hid AND item_type = 'medicine';
  IF NOT FOUND THEN RAISE EXCEPTION 'Medicine entry not found in this case'; END IF;

  _out := public.daycare_return_medicine(_case_item_id, _qty, _condition, COALESCE(NULLIF(_reason,''),'Exchange'), _ref);
  _in  := public.daycare_issue_medicine(_item.session_id, _new_medicine_id, _qty, NULL, _ref);

  UPDATE public.daycare_medicine_txns
     SET txn_type = CASE WHEN txn_type = 'issue' THEN 'exchange_out' ELSE txn_type END
   WHERE reference = _ref AND txn_type = 'issue';

  UPDATE public.daycare_medicine_txns
     SET txn_type = 'exchange_in'
   WHERE reference = _ref AND txn_type = 'exchange_out';

  RETURN jsonb_build_object('reference', _ref, 'returned', _out, 'issued', _in);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.recalc_daycare_bill(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.daycare_issue_medicine(uuid, uuid, numeric, numeric, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.daycare_return_medicine(uuid, numeric, text, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.daycare_exchange_medicine(uuid, numeric, uuid, text, text) FROM anon;

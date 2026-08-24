ALTER TABLE public.prescription_orders
  ADD COLUMN IF NOT EXISTS admission_id uuid REFERENCES public.ipd_admissions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ward_bed text DEFAULT '',
  ADD COLUMN IF NOT EXISTS ordered_by uuid,
  ADD COLUMN IF NOT EXISTS ordered_by_name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_by uuid,
  ADD COLUMN IF NOT EXISTS dispensed_by uuid,
  ADD COLUMN IF NOT EXISTS dispensed_by_name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS cancel_reason text DEFAULT '',
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid,
  ADD COLUMN IF NOT EXISTS cancelled_by_name text DEFAULT '';

ALTER TABLE public.prescription_order_items
  ADD COLUMN IF NOT EXISTS route text DEFAULT '',
  ADD COLUMN IF NOT EXISTS quantity_dispensed numeric NOT NULL DEFAULT 0;

ALTER TABLE public.prescription_orders DROP CONSTRAINT IF EXISTS prescription_orders_status_chk;
ALTER TABLE public.prescription_orders ADD CONSTRAINT prescription_orders_status_chk
  CHECK (status = ANY (ARRAY['Pending','Accepted','Partially Dispensed','Dispensed','Completed','Cancelled']));

CREATE INDEX IF NOT EXISTS idx_rx_orders_admission ON public.prescription_orders(admission_id);

-- Create an IPD medication order (clinical only — no stock movement, no billing)
CREATE OR REPLACE FUNCTION public.create_ipd_medication_order(_admission_id uuid, _items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _hid uuid := get_user_hospital_id(auth.uid());
  _adm public.ipd_admissions%ROWTYPE;
  _order public.prescription_orders%ROWTYPE;
  _who text := '';
  _mobile text := '';
  _it jsonb;
  _n int := 0;
BEGIN
  SELECT * INTO _adm FROM public.ipd_admissions WHERE id = _admission_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Admission not found'; END IF;
  IF _hid IS NULL THEN _hid := _adm.hospital_id; END IF;
  IF _adm.hospital_id <> _hid THEN RAISE EXCEPTION 'Not allowed'; END IF;

  SELECT COALESCE(full_name, '') INTO _who FROM public.profiles WHERE id = auth.uid();
  IF _adm.patient_id IS NOT NULL THEN
    SELECT mobile INTO _mobile FROM public.patients WHERE id = _adm.patient_id;
  END IF;

  INSERT INTO public.prescription_orders (
    hospital_id, patient_id, patient_name, registration_number, mobile,
    doctor_name, diagnosis, status, source, admission_id, ward_bed,
    ordered_by, ordered_by_name
  ) VALUES (
    _hid, _adm.patient_id, _adm.patient_name, _adm.registration_number,
    COALESCE(_mobile, COALESCE(_adm.contact_number, '')),
    COALESCE(_adm.admitting_doctor, ''), COALESCE(_adm.diagnosis, ''), 'Pending', 'IPD',
    _adm.id, TRIM(COALESCE(_adm.ward_name, '') || ' / ' || COALESCE(_adm.bed_number, '')),
    auth.uid(), COALESCE(_who, '')
  ) RETURNING * INTO _order;

  FOR _it IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb))
  LOOP
    IF COALESCE(_it->>'medicine_name', '') <> '' AND COALESCE((_it->>'quantity')::numeric, 0) > 0 THEN
      INSERT INTO public.prescription_order_items (
        hospital_id, order_id, medicine_id, medicine_name, dosage, route, frequency, duration, instructions, quantity
      ) VALUES (
        _hid, _order.id,
        NULLIF(_it->>'medicine_id','')::uuid,
        _it->>'medicine_name',
        COALESCE(_it->>'dosage',''),
        COALESCE(_it->>'route',''),
        COALESCE(_it->>'frequency',''),
        COALESCE(_it->>'duration',''),
        COALESCE(_it->>'instructions',''),
        (_it->>'quantity')::numeric
      );
      _n := _n + 1;
    END IF;
  END LOOP;

  IF _n = 0 THEN
    DELETE FROM public.prescription_orders WHERE id = _order.id;
    RAISE EXCEPTION 'At least one medicine with quantity is required';
  END IF;

  RETURN jsonb_build_object('order_id', _order.id, 'status', 'Pending', 'items', _n);
END;
$$;

REVOKE ALL ON FUNCTION public.create_ipd_medication_order(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_ipd_medication_order(uuid, jsonb) TO authenticated;

-- Cancel an IPD medication order (only before pharmacy accepts it)
CREATE OR REPLACE FUNCTION public.cancel_ipd_medication_order(_order_id uuid, _reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _hid uuid := get_user_hospital_id(auth.uid());
  _order public.prescription_orders%ROWTYPE;
  _who text := '';
BEGIN
  IF COALESCE(TRIM(_reason), '') = '' THEN RAISE EXCEPTION 'Cancellation reason is required'; END IF;
  SELECT * INTO _order FROM public.prescription_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF _hid IS NOT NULL AND _order.hospital_id <> _hid THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _order.status <> 'Pending' THEN
    RAISE EXCEPTION 'Order already % — cancellation is no longer allowed', _order.status;
  END IF;

  SELECT COALESCE(full_name, '') INTO _who FROM public.profiles WHERE id = auth.uid();

  UPDATE public.prescription_orders
     SET status = 'Cancelled', cancel_reason = TRIM(_reason),
         cancelled_at = now(), cancelled_by = auth.uid(), cancelled_by_name = COALESCE(_who, '')
   WHERE id = _order_id;

  RETURN jsonb_build_object('order_id', _order_id, 'status', 'Cancelled');
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_ipd_medication_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_ipd_medication_order(uuid, text) TO authenticated;

-- Pharmacy accepts an order (locks it from ward-side edits/cancellation)
CREATE OR REPLACE FUNCTION public.accept_prescription_order(_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _hid uuid := get_user_hospital_id(auth.uid());
  _order public.prescription_orders%ROWTYPE;
BEGIN
  SELECT * INTO _order FROM public.prescription_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF _hid IS NOT NULL AND _order.hospital_id <> _hid THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _order.status = 'Pending' THEN
    UPDATE public.prescription_orders
       SET status = 'Accepted', accepted_at = now(), accepted_by = auth.uid()
     WHERE id = _order_id;
    RETURN jsonb_build_object('order_id', _order_id, 'status', 'Accepted', 'changed', true);
  END IF;
  RETURN jsonb_build_object('order_id', _order_id, 'status', _order.status, 'changed', false);
END;
$$;

REVOKE ALL ON FUNCTION public.accept_prescription_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_prescription_order(uuid) TO authenticated;

-- Record what pharmacy actually dispensed (stock is deducted by the pharmacy sale itself)
CREATE OR REPLACE FUNCTION public.record_prescription_dispense(_order_id uuid, _items jsonb, _pharmacy_order_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _hid uuid := get_user_hospital_id(auth.uid());
  _order public.prescription_orders%ROWTYPE;
  _who text := '';
  _it jsonb;
  _pending numeric := 0;
  _status text;
BEGIN
  SELECT * INTO _order FROM public.prescription_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF _hid IS NOT NULL AND _order.hospital_id <> _hid THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _order.status IN ('Cancelled','Completed','Dispensed') THEN
    RETURN jsonb_build_object('order_id', _order_id, 'status', _order.status, 'changed', false);
  END IF;

  SELECT COALESCE(full_name, '') INTO _who FROM public.profiles WHERE id = auth.uid();

  FOR _it IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb))
  LOOP
    UPDATE public.prescription_order_items i
       SET quantity_dispensed = LEAST(i.quantity, i.quantity_dispensed + GREATEST(COALESCE((_it->>'quantity')::numeric, 0), 0))
     WHERE i.id = NULLIF(_it->>'item_id','')::uuid AND i.order_id = _order_id;
  END LOOP;

  SELECT COALESCE(SUM(GREATEST(quantity - quantity_dispensed, 0)), 0) INTO _pending
    FROM public.prescription_order_items
   WHERE order_id = _order_id AND COALESCE(status,'Pending') <> 'Cancelled';

  _status := CASE WHEN _pending <= 0 THEN 'Dispensed' ELSE 'Partially Dispensed' END;

  UPDATE public.prescription_orders
     SET status = _status,
         dispensed_at = COALESCE(dispensed_at, now()),
         completed_at = CASE WHEN _status = 'Dispensed' THEN now() ELSE completed_at END,
         dispensed_by = auth.uid(),
         dispensed_by_name = COALESCE(_who, ''),
         pharmacy_order_id = COALESCE(_pharmacy_order_id, pharmacy_order_id)
   WHERE id = _order_id;

  RETURN jsonb_build_object('order_id', _order_id, 'status', _status, 'pending_qty', _pending, 'changed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.record_prescription_dispense(uuid, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_prescription_dispense(uuid, jsonb, uuid) TO authenticated;
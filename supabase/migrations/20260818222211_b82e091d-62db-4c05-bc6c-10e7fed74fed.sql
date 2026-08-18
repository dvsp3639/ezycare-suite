CREATE TABLE public.prescription_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  appointment_id uuid UNIQUE REFERENCES public.appointments(id) ON DELETE CASCADE,
  patient_id uuid,
  patient_name text NOT NULL DEFAULT '',
  registration_number text NOT NULL DEFAULT '',
  mobile text DEFAULT '',
  doctor_name text NOT NULL DEFAULT '',
  diagnosis text DEFAULT '',
  status text NOT NULL DEFAULT 'Pending',
  prescribed_at timestamptz NOT NULL DEFAULT now(),
  dispensed_at timestamptz,
  completed_at timestamptz,
  pharmacy_order_id uuid REFERENCES public.pharmacy_orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prescription_orders_status_chk CHECK (status IN ('Pending','Dispensed','Completed','Cancelled'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.prescription_orders TO authenticated;
GRANT ALL ON public.prescription_orders TO service_role;
ALTER TABLE public.prescription_orders ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER set_hospital_id_prescription_orders BEFORE INSERT ON public.prescription_orders FOR EACH ROW EXECUTE FUNCTION auto_set_hospital_id();
CREATE TRIGGER set_updated_at_prescription_orders BEFORE UPDATE ON public.prescription_orders FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE POLICY "hospital_access_prescription_orders" ON public.prescription_orders FOR ALL TO authenticated USING (hospital_id = get_user_hospital_id(auth.uid())) WITH CHECK (hospital_id = get_user_hospital_id(auth.uid()));
CREATE POLICY "super_admin_prescription_orders" ON public.prescription_orders FOR ALL TO authenticated USING (has_role(auth.uid(), 'super_admin')) WITH CHECK (has_role(auth.uid(), 'super_admin'));

CREATE TABLE public.prescription_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  order_id uuid NOT NULL REFERENCES public.prescription_orders(id) ON DELETE CASCADE,
  medicine_id uuid REFERENCES public.medicines(id) ON DELETE SET NULL,
  medicine_name text NOT NULL,
  dosage text DEFAULT '',
  frequency text DEFAULT '',
  duration text DEFAULT '',
  instructions text DEFAULT '',
  quantity numeric NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.prescription_order_items TO authenticated;
GRANT ALL ON public.prescription_order_items TO service_role;
ALTER TABLE public.prescription_order_items ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER set_hospital_id_prescription_order_items BEFORE INSERT ON public.prescription_order_items FOR EACH ROW EXECUTE FUNCTION auto_set_hospital_id();
CREATE POLICY "hospital_access_prescription_order_items" ON public.prescription_order_items FOR ALL TO authenticated USING (hospital_id = get_user_hospital_id(auth.uid())) WITH CHECK (hospital_id = get_user_hospital_id(auth.uid()));
CREATE POLICY "super_admin_prescription_order_items" ON public.prescription_order_items FOR ALL TO authenticated USING (has_role(auth.uid(), 'super_admin')) WITH CHECK (has_role(auth.uid(), 'super_admin'));

CREATE INDEX idx_prescription_orders_status ON public.prescription_orders(hospital_id, status, prescribed_at DESC);
CREATE INDEX idx_prescription_order_items_order ON public.prescription_order_items(order_id);

-- Idempotent upsert: one order per appointment. Already dispensed/completed orders are never overwritten.
CREATE OR REPLACE FUNCTION public.upsert_prescription_order(
  _appointment_id uuid,
  _items jsonb,
  _diagnosis text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _hid uuid := get_user_hospital_id(auth.uid());
  _appt public.appointments%ROWTYPE;
  _order public.prescription_orders%ROWTYPE;
  _mobile text := '';
  _it jsonb;
BEGIN
  SELECT * INTO _appt FROM public.appointments WHERE id = _appointment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found'; END IF;
  IF _hid IS NULL THEN _hid := _appt.hospital_id; END IF;
  IF _appt.hospital_id <> _hid THEN RAISE EXCEPTION 'Not allowed'; END IF;

  IF _appt.patient_id IS NOT NULL THEN
    SELECT mobile INTO _mobile FROM public.patients WHERE id = _appt.patient_id;
  END IF;

  SELECT * INTO _order FROM public.prescription_orders WHERE appointment_id = _appointment_id;

  IF FOUND THEN
    IF _order.status IN ('Dispensed','Completed') THEN
      RETURN jsonb_build_object('order_id', _order.id, 'status', _order.status, 'updated', false);
    END IF;
    UPDATE public.prescription_orders
       SET diagnosis = COALESCE(NULLIF(_diagnosis, ''), diagnosis),
           doctor_name = _appt.doctor_name,
           patient_name = _appt.patient_name,
           registration_number = _appt.registration_number,
           mobile = COALESCE(_mobile, '')
     WHERE id = _order.id;
    DELETE FROM public.prescription_order_items WHERE order_id = _order.id;
  ELSE
    INSERT INTO public.prescription_orders (
      hospital_id, appointment_id, patient_id, patient_name, registration_number,
      mobile, doctor_name, diagnosis, status
    ) VALUES (
      _hid, _appointment_id, _appt.patient_id, _appt.patient_name, _appt.registration_number,
      COALESCE(_mobile, ''), _appt.doctor_name, COALESCE(_diagnosis, ''), 'Pending'
    ) RETURNING * INTO _order;
  END IF;

  FOR _it IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb))
  LOOP
    IF COALESCE(_it->>'medicine_name', '') <> '' THEN
      INSERT INTO public.prescription_order_items (
        hospital_id, order_id, medicine_id, medicine_name, dosage, frequency, duration, instructions, quantity
      ) VALUES (
        _hid, _order.id,
        NULLIF(_it->>'medicine_id','')::uuid,
        _it->>'medicine_name',
        COALESCE(_it->>'dosage',''),
        COALESCE(_it->>'frequency',''),
        COALESCE(_it->>'duration',''),
        COALESCE(_it->>'instructions',''),
        COALESCE((_it->>'quantity')::numeric, 1)
      );
    END IF;
  END LOOP;

  -- no items left => remove the empty order so pharmacy queue stays clean
  IF NOT EXISTS (SELECT 1 FROM public.prescription_order_items WHERE order_id = _order.id) THEN
    DELETE FROM public.prescription_orders WHERE id = _order.id;
    RETURN jsonb_build_object('order_id', NULL, 'status', 'None', 'updated', true);
  END IF;

  RETURN jsonb_build_object('order_id', _order.id, 'status', 'Pending', 'updated', true);
END;
$$;

-- Marks a prescription order dispensed/completed exactly once (no duplicate stock deduction).
CREATE OR REPLACE FUNCTION public.complete_prescription_order(
  _order_id uuid,
  _pharmacy_order_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _hid uuid := get_user_hospital_id(auth.uid());
  _order public.prescription_orders%ROWTYPE;
BEGIN
  SELECT * INTO _order FROM public.prescription_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Prescription order not found'; END IF;
  IF _hid IS NOT NULL AND _order.hospital_id <> _hid THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _order.status = 'Completed' THEN
    RETURN jsonb_build_object('order_id', _order.id, 'status', 'Completed', 'changed', false);
  END IF;

  UPDATE public.prescription_orders
     SET status = 'Completed',
         dispensed_at = COALESCE(dispensed_at, now()),
         completed_at = now(),
         pharmacy_order_id = COALESCE(_pharmacy_order_id, pharmacy_order_id)
   WHERE id = _order_id;

  RETURN jsonb_build_object('order_id', _order.id, 'status', 'Completed', 'changed', true);
END;
$$;
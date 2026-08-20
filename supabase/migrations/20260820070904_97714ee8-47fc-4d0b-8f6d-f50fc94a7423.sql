ALTER TABLE public.prescription_orders
  ADD COLUMN IF NOT EXISTS daycare_session_id uuid REFERENCES public.daycare_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'OPD';

ALTER TABLE public.pharmacy_orders
  ADD COLUMN IF NOT EXISTS daycare_session_id uuid REFERENCES public.daycare_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payments jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS amount_paid numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'Paid';

CREATE UNIQUE INDEX IF NOT EXISTS prescription_orders_daycare_open_uniq
  ON public.prescription_orders (daycare_session_id)
  WHERE daycare_session_id IS NOT NULL AND status = 'Pending';

CREATE OR REPLACE FUNCTION public.daycare_send_medicines_to_pharmacy(_session_id uuid, _items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _hid uuid := public.get_user_hospital_id(auth.uid());
  _s public.daycare_sessions%ROWTYPE;
  _order public.prescription_orders%ROWTYPE;
  _it jsonb;
  _qty numeric;
  _name text;
  _mid uuid;
  _existing uuid;
  _count int := 0;
BEGIN
  IF _hid IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'At least one medicine is required';
  END IF;

  SELECT * INTO _s FROM public.daycare_sessions WHERE id = _session_id AND hospital_id = _hid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Day Care case not found for this hospital'; END IF;

  SELECT * INTO _order FROM public.prescription_orders
   WHERE daycare_session_id = _session_id AND status = 'Pending'
   FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.prescription_orders (
      hospital_id, appointment_id, patient_id, patient_name, registration_number,
      mobile, doctor_name, diagnosis, status, source, daycare_session_id
    ) VALUES (
      _hid, NULL, _s.patient_id, COALESCE(_s.patient_name, ''), COALESCE(_s.registration_number, ''),
      COALESCE(_s.mobile, ''), COALESCE(NULLIF(_s.doctor_name, ''), 'Day Care'),
      COALESCE(_s.diagnosis, ''), 'Pending', 'Day Care', _session_id
    ) RETURNING * INTO _order;
  END IF;

  FOR _it IN SELECT * FROM jsonb_array_elements(_items)
  LOOP
    _name := COALESCE(_it->>'medicine_name', '');
    _qty := COALESCE((_it->>'quantity')::numeric, 0);
    _mid := NULLIF(_it->>'medicine_id', '')::uuid;
    CONTINUE WHEN _name = '' OR _qty <= 0;

    SELECT id INTO _existing FROM public.prescription_order_items
     WHERE order_id = _order.id
       AND ((_mid IS NOT NULL AND medicine_id = _mid) OR (_mid IS NULL AND lower(medicine_name) = lower(_name)))
     LIMIT 1;

    IF _existing IS NOT NULL THEN
      UPDATE public.prescription_order_items SET quantity = quantity + _qty WHERE id = _existing;
    ELSE
      INSERT INTO public.prescription_order_items (
        hospital_id, order_id, medicine_id, medicine_name, dosage, frequency, duration, instructions, quantity
      ) VALUES (
        _hid, _order.id, _mid, _name,
        COALESCE(_it->>'dosage',''), COALESCE(_it->>'frequency',''), COALESCE(_it->>'duration',''),
        COALESCE(_it->>'instructions',''), _qty
      );
    END IF;
    _count := _count + 1;
  END LOOP;

  RETURN jsonb_build_object('order_id', _order.id, 'items', _count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_pharmacy_sale(_order jsonb, _items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  _hospital_id uuid;
  _order_id uuid;
  _item jsonb;
  _medicine_id uuid;
  _quantity integer;
  _is_return boolean;
  _current_stock integer;
  _inserted public.pharmacy_orders%ROWTYPE;
BEGIN
  _hospital_id := public.get_user_hospital_id(auth.uid());

  IF _hospital_id IS NULL THEN
    RAISE EXCEPTION 'No hospital access found for this user';
  END IF;

  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'At least one medicine is required';
  END IF;

  _is_return := COALESCE((_order->>'issue_type') ILIKE '%Return%', false);

  FOR _item IN SELECT * FROM jsonb_array_elements(_items)
  LOOP
    _medicine_id := NULLIF(_item->>'medicine_id', '')::uuid;
    _quantity := COALESCE((_item->>'quantity')::integer, 0);

    IF _quantity <= 0 THEN
      RAISE EXCEPTION 'Medicine quantity must be greater than zero';
    END IF;

    IF _medicine_id IS NOT NULL AND NOT _is_return THEN
      SELECT stock INTO _current_stock
      FROM public.medicines
      WHERE id = _medicine_id AND hospital_id = _hospital_id
      FOR UPDATE;

      IF _current_stock IS NULL THEN
        RAISE EXCEPTION 'Medicine not found for this hospital';
      END IF;

      IF _current_stock < _quantity THEN
        RAISE EXCEPTION 'Insufficient stock for %', COALESCE(_item->>'medicine_name', 'selected medicine');
      END IF;
    END IF;
  END LOOP;

  INSERT INTO public.pharmacy_orders (
    hospital_id, issue_type, patient_name, registration_number, mobile, age, gender,
    doctor_name, issue_date, total_amount, discount, gst_amount, net_amount,
    payment_mode, status, sale_channel, customer_name, customer_mobile, completed_at,
    daycare_session_id, payments, amount_paid, payment_status
  ) VALUES (
    _hospital_id,
    COALESCE(NULLIF(_order->>'issue_type', ''), 'OP Sale'),
    COALESCE(NULLIF(_order->>'patient_name', ''), NULLIF(_order->>'customer_name', ''), 'Walk-in Customer'),
    COALESCE(_order->>'registration_number', ''),
    COALESCE(_order->>'mobile', _order->>'customer_mobile', ''),
    NULLIF(_order->>'age', '')::integer,
    COALESCE(_order->>'gender', ''),
    COALESCE(_order->>'doctor_name', ''),
    COALESCE(NULLIF(_order->>'issue_date', '')::date, CURRENT_DATE),
    COALESCE((_order->>'total_amount')::numeric, 0),
    COALESCE((_order->>'discount')::numeric, 0),
    COALESCE((_order->>'gst_amount')::numeric, 0),
    COALESCE((_order->>'net_amount')::numeric, 0),
    COALESCE(NULLIF(_order->>'payment_mode', ''), 'Cash'),
    'Completed',
    COALESCE(NULLIF(_order->>'sale_channel', ''), 'Patient'),
    COALESCE(NULLIF(_order->>'customer_name', ''), NULLIF(_order->>'patient_name', ''), 'Walk-in Customer'),
    COALESCE(_order->>'customer_mobile', _order->>'mobile', ''),
    now(),
    NULLIF(_order->>'daycare_session_id', '')::uuid,
    COALESCE(_order->'payments', '[]'::jsonb),
    COALESCE((_order->>'amount_paid')::numeric, COALESCE((_order->>'net_amount')::numeric, 0)),
    COALESCE(NULLIF(_order->>'payment_status', ''), 'Paid')
  ) RETURNING * INTO _inserted;

  _order_id := _inserted.id;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items)
  LOOP
    _medicine_id := NULLIF(_item->>'medicine_id', '')::uuid;
    _quantity := COALESCE((_item->>'quantity')::integer, 0);

    INSERT INTO public.pharmacy_order_items (
      hospital_id, order_id, medicine_id, medicine_name, batch_no, quantity, mrp, discount, gst_percent, amount
    ) VALUES (
      _hospital_id, _order_id, _medicine_id,
      COALESCE(_item->>'medicine_name', ''),
      COALESCE(_item->>'batch_no', ''),
      _quantity,
      COALESCE((_item->>'mrp')::numeric, 0),
      COALESCE((_item->>'discount')::numeric, 0),
      COALESCE((_item->>'gst_percent')::numeric, 12),
      COALESCE((_item->>'amount')::numeric, 0)
    );

    IF _medicine_id IS NOT NULL THEN
      UPDATE public.medicines
      SET stock = stock + CASE WHEN _is_return THEN _quantity ELSE -_quantity END,
          updated_at = now()
      WHERE id = _medicine_id AND hospital_id = _hospital_id;
    END IF;
  END LOOP;

  RETURN to_jsonb(_inserted);
END;
$function$;
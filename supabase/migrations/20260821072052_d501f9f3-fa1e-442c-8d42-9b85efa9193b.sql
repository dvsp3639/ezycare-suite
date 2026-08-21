-- Fix: profile name lookup used profiles.id instead of profiles.user_id, and
-- vendor payments allowed overpaying an invoice.

CREATE OR REPLACE FUNCTION public.record_vendor_payment(_vendor_id uuid, _bill_id uuid, _splits jsonb, _notes text DEFAULT NULL, _paid_on date DEFAULT NULL, _kind text DEFAULT 'payment')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _split jsonb; _amt numeric; _total numeric := 0; _vendor_name text := '';
  _bill_no text; _outstanding numeric;
BEGIN
  _hospital_id := public.get_user_hospital_id(_user);
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  IF jsonb_typeof(_splits) <> 'array' OR jsonb_array_length(_splits) = 0 THEN
    RAISE EXCEPTION 'At least one payment line is required';
  END IF;

  SELECT full_name INTO _user_name FROM public.profiles WHERE user_id = _user;

  IF _bill_id IS NOT NULL THEN
    SELECT vendor, invoice_no, COALESCE(vendor_id, _vendor_id), outstanding_amount
      INTO _vendor_name, _bill_no, _vendor_id, _outstanding
      FROM public.purchase_bills WHERE id = _bill_id AND hospital_id = _hospital_id;
    IF _bill_no IS NULL AND _vendor_name IS NULL THEN RAISE EXCEPTION 'Purchase invoice not found'; END IF;
  END IF;
  IF _vendor_id IS NOT NULL THEN
    SELECT name INTO _vendor_name FROM public.vendors WHERE id = _vendor_id;
  END IF;

  SELECT COALESCE(sum(ROUND(COALESCE(NULLIF(s->>'amount','')::numeric, 0), 2)), 0)
    INTO _total
    FROM jsonb_array_elements(_splits) s
   WHERE COALESCE(NULLIF(s->>'amount','')::numeric, 0) > 0;

  IF _total <= 0 THEN RAISE EXCEPTION 'Payment amount must be greater than zero'; END IF;
  IF _bill_id IS NOT NULL AND _total > COALESCE(_outstanding, 0) + 0.01 THEN
    RAISE EXCEPTION 'Payment of % exceeds outstanding balance of %', _total, COALESCE(_outstanding, 0);
  END IF;

  FOR _split IN SELECT * FROM jsonb_array_elements(_splits) LOOP
    _amt := ROUND(COALESCE(NULLIF(_split->>'amount','')::numeric, 0), 2);
    IF _amt <= 0 THEN CONTINUE; END IF;
    INSERT INTO public.vendor_payments (
      hospital_id, vendor_id, vendor_name, purchase_bill_id, kind, amount,
      payment_mode, reference_no, paid_on, notes, created_by, created_by_name
    ) VALUES (
      _hospital_id, _vendor_id, COALESCE(_vendor_name,''), _bill_id,
      CASE WHEN _bill_id IS NULL THEN 'advance' ELSE COALESCE(_kind,'payment') END,
      _amt,
      COALESCE(NULLIF(_split->>'mode',''), 'Cash'),
      NULLIF(_split->>'referenceNo',''),
      COALESCE(_paid_on, CURRENT_DATE),
      _notes, _user, _user_name
    );
  END LOOP;

  IF _bill_id IS NOT NULL THEN PERFORM public.recalc_purchase_bill_payable(_bill_id); END IF;

  INSERT INTO public.vendor_ledger_audit (hospital_id, action, reference_type, reference_id, reference_no, vendor_id, vendor_name, amount, details, performed_by, performed_by_name)
  VALUES (_hospital_id,
    CASE WHEN _bill_id IS NULL THEN 'Advance Paid' ELSE 'Payment Added' END,
    CASE WHEN _bill_id IS NULL THEN 'vendor' ELSE 'purchase_bill' END,
    COALESCE(_bill_id, _vendor_id), _bill_no, _vendor_id, _vendor_name, _total,
    jsonb_build_object('splits', _splits, 'notes', _notes), _user, _user_name);

  RETURN COALESCE((SELECT jsonb_build_object(
      'bill_id', _bill_id, 'paid_total', _total,
      'paid_amount', pb.paid_amount, 'outstanding', pb.outstanding_amount, 'status', pb.payment_status)
    FROM public.purchase_bills pb WHERE pb.id = _bill_id), jsonb_build_object('bill_id', NULL, 'paid_total', _total))
    || jsonb_build_object('recorded', _total);
END; $$;

CREATE OR REPLACE FUNCTION public.create_purchase_return(_bill_id uuid, _items jsonb, _reason text DEFAULT NULL, _return_date date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _ret_id uuid; _item jsonb; _qty numeric; _rate numeric; _val numeric; _total numeric := 0;
  _bi record; _vendor_id uuid; _vendor_name text; _bill_no text; _returned numeric;
BEGIN
  _hospital_id := public.get_user_hospital_id(_user);
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'Select at least one item to return';
  END IF;

  SELECT full_name INTO _user_name FROM public.profiles WHERE user_id = _user;
  SELECT vendor_id, vendor, invoice_no INTO _vendor_id, _vendor_name, _bill_no
    FROM public.purchase_bills WHERE id = _bill_id AND hospital_id = _hospital_id;
  IF _bill_no IS NULL AND _vendor_name IS NULL THEN RAISE EXCEPTION 'Purchase invoice not found'; END IF;

  INSERT INTO public.purchase_returns (hospital_id, purchase_bill_id, vendor_id, vendor_name, return_no, return_date, reason, created_by, created_by_name)
  VALUES (_hospital_id, _bill_id, _vendor_id, COALESCE(_vendor_name,''),
          'PR-' || to_char(now(),'YYYYMMDDHH24MISS'), COALESCE(_return_date, CURRENT_DATE), _reason, _user, _user_name)
  RETURNING id INTO _ret_id;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _qty := ROUND(COALESCE(NULLIF(_item->>'quantity','')::numeric, 0), 2);
    IF _qty <= 0 THEN CONTINUE; END IF;

    SELECT * INTO _bi FROM public.purchase_bill_items
      WHERE id = (_item->>'billItemId')::uuid AND purchase_bill_id = _bill_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invoice line not found'; END IF;

    SELECT COALESCE(sum(pri.quantity),0) INTO _returned
      FROM public.purchase_return_items pri
      JOIN public.purchase_returns pr ON pr.id = pri.purchase_return_id
     WHERE pri.purchase_bill_item_id = _bi.id;

    IF _qty + _returned > (_bi.quantity + _bi.free_quantity) THEN
      RAISE EXCEPTION 'Return quantity for % exceeds purchased quantity', _bi.medicine_name;
    END IF;

    _rate := COALESCE(NULLIF(_item->>'rate','')::numeric, _bi.purchase_rate, 0);
    _val := ROUND(_qty * _rate, 2);
    _total := _total + _val;

    INSERT INTO public.purchase_return_items (
      hospital_id, purchase_return_id, purchase_bill_item_id, medicine_id, medicine_name,
      batch_no, expiry_date, quantity, rate, value
    ) VALUES (
      _hospital_id, _ret_id, _bi.id, _bi.medicine_id, _bi.medicine_name,
      _bi.batch_no, _bi.expiry_date, _qty, _rate, _val
    );

    IF _bi.medicine_id IS NOT NULL THEN
      UPDATE public.medicines
        SET stock = GREATEST(COALESCE(stock,0) - _qty, 0), updated_at = now()
      WHERE id = _bi.medicine_id AND hospital_id = _hospital_id;
    END IF;
  END LOOP;

  IF _total <= 0 THEN RAISE EXCEPTION 'Return value must be greater than zero'; END IF;

  UPDATE public.purchase_returns SET total_value = _total WHERE id = _ret_id;
  PERFORM public.recalc_purchase_bill_payable(_bill_id);

  INSERT INTO public.vendor_ledger_audit (hospital_id, action, reference_type, reference_id, reference_no, vendor_id, vendor_name, amount, details, performed_by, performed_by_name)
  VALUES (_hospital_id, 'Purchase Returned', 'purchase_return', _ret_id, _bill_no, _vendor_id, _vendor_name, _total,
          jsonb_build_object('items', _items, 'reason', _reason), _user, _user_name);

  RETURN (SELECT jsonb_build_object('return_id', _ret_id, 'total_value', _total,
            'outstanding', pb.outstanding_amount, 'status', pb.payment_status)
          FROM public.purchase_bills pb WHERE pb.id = _bill_id);
END; $$;

CREATE OR REPLACE FUNCTION public.allocate_vendor_advance(_vendor_id uuid, _bill_id uuid, _amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _advance numeric; _allocated numeric; _remaining numeric; _out numeric; _vendor_name text; _bill_no text;
BEGIN
  _hospital_id := public.get_user_hospital_id(_user);
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  SELECT full_name INTO _user_name FROM public.profiles WHERE user_id = _user;
  SELECT name INTO _vendor_name FROM public.vendors WHERE id = _vendor_id;

  SELECT COALESCE(sum(amount),0) INTO _advance FROM public.vendor_payments
    WHERE vendor_id = _vendor_id AND kind = 'advance';
  SELECT COALESCE(sum(amount),0) INTO _allocated FROM public.vendor_payments
    WHERE vendor_id = _vendor_id AND kind = 'advance_allocation';
  _remaining := ROUND(_advance - _allocated, 2);

  SELECT outstanding_amount, invoice_no INTO _out, _bill_no FROM public.purchase_bills
    WHERE id = _bill_id AND hospital_id = _hospital_id;
  IF _out IS NULL THEN RAISE EXCEPTION 'Purchase invoice not found'; END IF;

  _amount := ROUND(COALESCE(_amount, 0), 2);
  IF _amount <= 0 THEN RAISE EXCEPTION 'Allocation amount must be greater than zero'; END IF;
  IF _amount > _remaining THEN RAISE EXCEPTION 'Only % available as unallocated advance', _remaining; END IF;
  IF _amount > _out THEN RAISE EXCEPTION 'Allocation exceeds invoice outstanding of %', _out; END IF;

  INSERT INTO public.vendor_payments (hospital_id, vendor_id, vendor_name, purchase_bill_id, kind, amount, payment_mode, paid_on, notes, created_by, created_by_name)
  VALUES (_hospital_id, _vendor_id, COALESCE(_vendor_name,''), _bill_id, 'advance_allocation', _amount, 'Advance', CURRENT_DATE, 'Advance allocated to invoice', _user, _user_name);

  PERFORM public.recalc_purchase_bill_payable(_bill_id);

  INSERT INTO public.vendor_ledger_audit (hospital_id, action, reference_type, reference_id, reference_no, vendor_id, vendor_name, amount, details, performed_by, performed_by_name)
  VALUES (_hospital_id, 'Credit Applied', 'purchase_bill', _bill_id, _bill_no, _vendor_id, _vendor_name, _amount, '{}'::jsonb, _user, _user_name);

  RETURN (SELECT jsonb_build_object('allocated', _amount, 'outstanding', pb.outstanding_amount, 'status', pb.payment_status)
          FROM public.purchase_bills pb WHERE pb.id = _bill_id);
END; $$;
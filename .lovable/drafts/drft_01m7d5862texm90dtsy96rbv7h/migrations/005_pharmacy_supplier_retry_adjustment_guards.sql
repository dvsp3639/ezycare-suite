-- Phase 8 supplier posting and phase 9 adjustment tenancy. No historical writes.

CREATE OR REPLACE FUNCTION public.pharmacy_record_vendor_payment(_vendor_id uuid, _bill_id uuid, _splits jsonb, _notes text DEFAULT NULL::text, _paid_on date DEFAULT NULL::date, _kind text DEFAULT 'payment'::text, _request_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _split jsonb; _amt numeric; _total numeric := 0; _vendor_name text := '';
  _bill_no text; _outstanding numeric;
  _request public.pharmacy_operation_requests; _payload jsonb; _response jsonb;

BEGIN
  IF _request_id IS NULL THEN RAISE EXCEPTION 'Durable supplier request identity is required'; END IF;
  SELECT CASE WHEN count(DISTINCT hospital_id)=1 THEN min(hospital_id::text)::uuid END INTO _hospital_id FROM public.user_roles WHERE user_id=_user AND hospital_id IS NOT NULL;
  PERFORM public.pharmacy_require_permission(_hospital_id,'settle');
  PERFORM pg_advisory_xact_lock(hashtextextended(_hospital_id::text,111));
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  _payload := jsonb_build_object('vendor',_vendor_id,'bill',_bill_id,'splits',_splits,'notes',_notes,'date',_paid_on,'kind',_kind);
  SELECT * INTO _request FROM public.pharmacy_operation_requests WHERE hospital_id=_hospital_id AND operation='record_vendor_payment' AND request_id=_request_id;
  IF FOUND THEN IF _request.payload<>_payload THEN RAISE EXCEPTION 'Supplier retry content changed'; END IF; RETURN _request.response; END IF;
  IF jsonb_typeof(_splits) <> 'array' OR jsonb_array_length(_splits) = 0 THEN
    RAISE EXCEPTION 'At least one payment line is required';
  END IF;

  SELECT full_name INTO _user_name FROM public.profiles WHERE user_id = _user;

  IF _kind<>'payment' THEN RAISE EXCEPTION 'Invalid settlement kind'; END IF;
  IF _bill_id IS NOT NULL AND _vendor_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.purchase_bills WHERE id=_bill_id AND vendor_id=_vendor_id AND hospital_id=_hospital_id) THEN RAISE EXCEPTION 'Supplier invoice mismatch'; END IF;
  IF _bill_id IS NULL AND _vendor_id IS NULL THEN RAISE EXCEPTION 'Supplier is required'; END IF;
  IF _bill_id IS NOT NULL THEN
    SELECT vendor, invoice_no, COALESCE(vendor_id, _vendor_id), outstanding_amount
      INTO _vendor_name, _bill_no, _vendor_id, _outstanding
      FROM public.purchase_bills WHERE id = _bill_id AND hospital_id = _hospital_id FOR UPDATE;
    IF _bill_no IS NULL AND _vendor_name IS NULL THEN RAISE EXCEPTION 'Purchase invoice not found'; END IF;
  END IF;
  IF _vendor_id IS NOT NULL THEN
    SELECT name INTO _vendor_name FROM public.vendors WHERE id = _vendor_id AND hospital_id=_hospital_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Supplier identity is invalid'; END IF;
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
    IF _amt<=0 OR _amt::text IN ('NaN','Infinity','-Infinity') OR _split->>'mode' NOT IN ('Cash','UPI','Card','Bank Transfer','Cheque') OR _split->>'mode' IS NULL THEN RAISE EXCEPTION 'Invalid supplier payment split'; END IF;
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

  _response := COALESCE((SELECT jsonb_build_object(
      'bill_id', _bill_id, 'paid_total', _total,
      'paid_amount', pb.paid_amount, 'outstanding', pb.outstanding_amount, 'status', pb.payment_status)
    FROM public.purchase_bills pb WHERE pb.id = _bill_id), jsonb_build_object('bill_id', NULL, 'paid_total', _total))
    || jsonb_build_object('recorded', _total);
  INSERT INTO public.pharmacy_operation_requests(hospital_id,operation,request_id,payload,response,actor_id) VALUES(_hospital_id,'record_vendor_payment',_request_id,_payload,_response,auth.uid());
  RETURN _response;
END; $function$;

CREATE OR REPLACE FUNCTION public.pharmacy_allocate_vendor_advance(_vendor_id uuid, _bill_id uuid, _amount numeric, _request_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _advance numeric; _allocated numeric; _remaining numeric; _out numeric; _vendor_name text; _bill_no text;
  _request public.pharmacy_operation_requests; _payload jsonb; _response jsonb;

BEGIN
  IF _request_id IS NULL THEN RAISE EXCEPTION 'Durable supplier request identity is required'; END IF;
  SELECT CASE WHEN count(DISTINCT hospital_id)=1 THEN min(hospital_id::text)::uuid END INTO _hospital_id FROM public.user_roles WHERE user_id=_user AND hospital_id IS NOT NULL;
  PERFORM public.pharmacy_require_permission(_hospital_id,'settle');
  PERFORM pg_advisory_xact_lock(hashtextextended(_hospital_id::text,111));
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  _payload := jsonb_build_object('vendor',_vendor_id,'bill',_bill_id,'amount',_amount);
  SELECT * INTO _request FROM public.pharmacy_operation_requests WHERE hospital_id=_hospital_id AND operation='allocate_vendor_advance' AND request_id=_request_id;
  IF FOUND THEN IF _request.payload<>_payload THEN RAISE EXCEPTION 'Supplier retry content changed'; END IF; RETURN _request.response; END IF;
  SELECT full_name INTO _user_name FROM public.profiles WHERE user_id = _user;
  SELECT name INTO _vendor_name FROM public.vendors WHERE id = _vendor_id AND hospital_id = _hospital_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;
  SELECT COALESCE(sum(amount),0) INTO _advance FROM public.vendor_payments
    WHERE vendor_id = _vendor_id AND hospital_id = _hospital_id AND kind = 'advance';
  SELECT COALESCE(sum(amount),0) INTO _allocated FROM public.vendor_payments
    WHERE vendor_id = _vendor_id AND hospital_id = _hospital_id AND kind = 'advance_allocation';
  _remaining := ROUND(_advance - _allocated, 2);
  IF NOT EXISTS(SELECT 1 FROM public.purchase_bills WHERE id=_bill_id AND vendor_id=_vendor_id AND hospital_id=_hospital_id) THEN RAISE EXCEPTION 'Supplier invoice mismatch'; END IF;
  SELECT outstanding_amount, invoice_no INTO _out, _bill_no FROM public.purchase_bills
    WHERE id = _bill_id AND hospital_id = _hospital_id;
  IF _out IS NULL THEN RAISE EXCEPTION 'Purchase invoice not found'; END IF;
  _amount := ROUND(COALESCE(_amount, 0), 2);
  IF _amount::text IN ('NaN','Infinity','-Infinity') OR _amount <= 0 THEN RAISE EXCEPTION 'Allocation amount must be greater than zero'; END IF;
  IF _amount > _remaining THEN RAISE EXCEPTION 'Only % available as unallocated advance', _remaining; END IF;
  IF _amount > _out THEN RAISE EXCEPTION 'Allocation exceeds invoice outstanding of %', _out; END IF;
  INSERT INTO public.vendor_payments (hospital_id, vendor_id, vendor_name, purchase_bill_id, kind, amount, payment_mode, paid_on, notes, created_by, created_by_name)
  VALUES (_hospital_id, _vendor_id, COALESCE(_vendor_name,''), _bill_id, 'advance_allocation', _amount, 'Advance', CURRENT_DATE, 'Advance allocated to invoice', _user, _user_name);
  PERFORM public.recalc_purchase_bill_payable(_bill_id);
  INSERT INTO public.vendor_ledger_audit (hospital_id, action, reference_type, reference_id, reference_no, vendor_id, vendor_name, amount, details, performed_by, performed_by_name)
  VALUES (_hospital_id, 'Credit Applied', 'purchase_bill', _bill_id, _bill_no, _vendor_id, _vendor_name, _amount, '{}'::jsonb, _user, _user_name);
  _response := (SELECT jsonb_build_object('allocated', _amount, 'outstanding', pb.outstanding_amount, 'status', pb.payment_status)
          FROM public.purchase_bills pb WHERE pb.id = _bill_id);
  INSERT INTO public.pharmacy_operation_requests(hospital_id,operation,request_id,payload,response,actor_id) VALUES(_hospital_id,'allocate_vendor_advance',_request_id,_payload,_response,auth.uid());
  RETURN _response;
END; $function$;

CREATE OR REPLACE FUNCTION public.pharmacy_create_purchase_return(_bill_id uuid, _items jsonb, _reason text DEFAULT NULL::text, _return_date date DEFAULT NULL::date, _request_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _ret_id uuid; _item jsonb; _qty numeric; _rate numeric; _val numeric; _total numeric := 0;
  _bi record; _vendor_id uuid; _vendor_name text; _bill_no text; _returned numeric;
  _request public.pharmacy_operation_requests; _payload jsonb; _response jsonb;

BEGIN
  IF _request_id IS NULL THEN RAISE EXCEPTION 'Durable supplier request identity is required'; END IF;
  SELECT CASE WHEN count(DISTINCT hospital_id)=1 THEN min(hospital_id::text)::uuid END INTO _hospital_id FROM public.user_roles WHERE user_id=_user AND hospital_id IS NOT NULL;
  PERFORM public.pharmacy_require_permission(_hospital_id,'procure');
  PERFORM pg_advisory_xact_lock(hashtextextended(_hospital_id::text,111));
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  _payload := jsonb_build_object('bill',_bill_id,'items',_items,'reason',_reason,'date',_return_date);
  SELECT * INTO _request FROM public.pharmacy_operation_requests WHERE hospital_id=_hospital_id AND operation='create_purchase_return' AND request_id=_request_id;
  IF FOUND THEN IF _request.payload<>_payload THEN RAISE EXCEPTION 'Supplier retry content changed'; END IF; RETURN _request.response; END IF;
  IF NULLIF(btrim(_reason),'') IS NULL THEN RAISE EXCEPTION 'Purchase return reason required'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'Select at least one item to return';
  END IF;

  SELECT full_name INTO _user_name FROM public.profiles WHERE user_id = _user;
  SELECT vendor_id, vendor, invoice_no INTO _vendor_id, _vendor_name, _bill_no
    FROM public.purchase_bills WHERE id = _bill_id AND hospital_id = _hospital_id FOR UPDATE;
  IF _bill_no IS NULL AND _vendor_name IS NULL THEN RAISE EXCEPTION 'Purchase invoice not found'; END IF;

  INSERT INTO public.purchase_returns (hospital_id, purchase_bill_id, vendor_id, vendor_name, return_no, return_date, reason, created_by, created_by_name)
  VALUES (_hospital_id, _bill_id, _vendor_id, COALESCE(_vendor_name,''),
          'PR-' || to_char(now(),'YYYYMMDDHH24MISS'), COALESCE(_return_date, CURRENT_DATE), _reason, _user, _user_name)
  RETURNING id INTO _ret_id;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _qty := ROUND(COALESCE(NULLIF(_item->>'quantity','')::numeric, 0), 2);
    IF _qty<=0 OR _qty<>trunc(_qty) OR _qty::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid purchase return quantity'; END IF;

    SELECT * INTO _bi FROM public.purchase_bill_items
      WHERE id = (_item->>'billItemId')::uuid AND purchase_bill_id = _bill_id AND hospital_id=_hospital_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invoice line not found'; END IF;

    SELECT COALESCE(sum(pri.quantity),0) INTO _returned
      FROM public.purchase_return_items pri
      JOIN public.purchase_returns pr ON pr.id = pri.purchase_return_id
     WHERE pri.purchase_bill_item_id = _bi.id;

    IF _qty + _returned > (_bi.quantity + _bi.free_quantity) THEN
      RAISE EXCEPTION 'Return quantity for % exceeds purchased quantity', _bi.medicine_name;
    END IF;

    _rate := CASE WHEN _bi.quantity+_bi.free_quantity>0 THEN _bi.amount/(_bi.quantity+_bi.free_quantity) ELSE 0 END;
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
      IF NOT EXISTS(SELECT 1 FROM public.medicines WHERE id=_bi.medicine_id AND hospital_id=_hospital_id AND batch_no IS NOT DISTINCT FROM _bi.batch_no AND expiry_date IS NOT DISTINCT FROM _bi.expiry_date AND stock>=_qty FOR UPDATE) THEN RAISE EXCEPTION 'Original purchased batch unavailable or insufficient stock'; END IF;
      PERFORM set_config('pharmacy.movement','purchase_return',true);PERFORM set_config('pharmacy.source_table','purchase_returns',true);PERFORM set_config('pharmacy.source_id',_ret_id::text,true);PERFORM set_config('pharmacy.reason',_reason,true);
      UPDATE public.medicines
        SET stock = stock - _qty, updated_at = now()
      WHERE id = _bi.medicine_id AND hospital_id = _hospital_id;
    END IF;
  END LOOP;

  IF _total <= 0 THEN RAISE EXCEPTION 'Return value must be greater than zero'; END IF;

  UPDATE public.purchase_returns SET total_value = _total WHERE id = _ret_id;
  PERFORM public.recalc_purchase_bill_payable(_bill_id);

  INSERT INTO public.vendor_ledger_audit (hospital_id, action, reference_type, reference_id, reference_no, vendor_id, vendor_name, amount, details, performed_by, performed_by_name)
  VALUES (_hospital_id, 'Purchase Returned', 'purchase_return', _ret_id, _bill_no, _vendor_id, _vendor_name, _total,
          jsonb_build_object('items', _items, 'reason', _reason), _user, _user_name);

  _response := (SELECT jsonb_build_object('return_id', _ret_id, 'total_value', _total,
            'outstanding', pb.outstanding_amount, 'status', pb.payment_status)
          FROM public.purchase_bills pb WHERE pb.id = _bill_id);
  INSERT INTO public.pharmacy_operation_requests(hospital_id,operation,request_id,payload,response,actor_id) VALUES(_hospital_id,'create_purchase_return',_request_id,_payload,_response,auth.uid());
  RETURN _response;
END; $function$;

CREATE OR REPLACE FUNCTION public.request_stock_adjustment(_source text, _item_id uuid, _batch_no text, _direction text, _quantity numeric, _reason text, _notes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _hid uuid; _name text; _stock numeric; _uid uuid; _uname text; _row public.stock_adjustments;
BEGIN
  _uid := auth.uid();
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _quantity IS NULL OR _quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be greater than zero'; END IF;
  IF coalesce(btrim(_reason),'') = '' THEN RAISE EXCEPTION 'Reason is required'; END IF;
  IF _direction NOT IN ('increase','decrease') THEN RAISE EXCEPTION 'Invalid direction'; END IF;

  IF _source = 'medicine' THEN
    SELECT hospital_id, name, coalesce(stock,0) INTO _hid, _name, _stock FROM public.medicines WHERE id = _item_id;
  ELSIF _source = 'inventory' THEN
    SELECT hospital_id, name, coalesce(stock,0) INTO _hid, _name, _stock FROM public.inventory_items WHERE id = _item_id;
  ELSE
    RAISE EXCEPTION 'Invalid source';
  END IF;
  PERFORM public.pharmacy_require_permission(_hid,'adjust_request');
  IF _quantity<>trunc(_quantity) OR _quantity::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid adjustment quantity'; END IF;
  IF _hid IS NULL THEN RAISE EXCEPTION 'Item not found'; END IF;
  IF _direction = 'decrease' AND _quantity > _stock THEN
    RAISE EXCEPTION 'Adjustment quantity exceeds available stock (%)', _stock;
  END IF;

  SELECT full_name INTO _uname FROM public.profiles WHERE user_id = _uid;

  INSERT INTO public.stock_adjustments (
    hospital_id, source, item_id, item_name, batch_no, direction, quantity,
    reason, notes, requested_by, requested_by_name, stock_before
  ) VALUES (
    _hid, _source, _item_id, _name, coalesce(_batch_no,''), _direction, _quantity,
    _reason, coalesce(_notes,''), _uid, coalesce(_uname,''), _stock
  ) RETURNING * INTO _row;

  RETURN to_jsonb(_row);
END; $function$;

CREATE OR REPLACE FUNCTION public.review_stock_adjustment(_adjustment_id uuid, _approve boolean, _notes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid; _uname text; _adj public.stock_adjustments; _delta numeric; _new numeric; _cur numeric;
BEGIN
  _uid := auth.uid();
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT (public.has_role(_uid,'hospital_admin') OR public.has_role(_uid,'super_admin')) THEN
    RAISE EXCEPTION 'Only an administrator can approve or reject stock adjustments';
  END IF;

  SELECT * INTO _adj FROM public.stock_adjustments WHERE id = _adjustment_id FOR UPDATE;
  PERFORM public.pharmacy_require_permission(_adj.hospital_id,'adjust_review');
  IF _adj.id IS NULL THEN RAISE EXCEPTION 'Adjustment not found'; END IF;
  IF _adj.status <> 'Pending' THEN RAISE EXCEPTION 'This adjustment is already %', _adj.status; END IF;

  SELECT full_name INTO _uname FROM public.profiles WHERE user_id = _uid;

  IF NOT _approve THEN
    UPDATE public.stock_adjustments
      SET status='Rejected', reviewed_by=_uid, reviewed_by_name=coalesce(_uname,''),
          reviewed_at=now(), review_notes=coalesce(_notes,'')
      WHERE id=_adj.id RETURNING * INTO _adj;
    RETURN to_jsonb(_adj);
  END IF;

  _delta := CASE WHEN _adj.direction = 'increase' THEN _adj.quantity ELSE -_adj.quantity END;

  IF _adj.source = 'medicine' THEN
    SELECT coalesce(stock,0) INTO _cur FROM public.medicines WHERE id=_adj.item_id AND hospital_id=_adj.hospital_id FOR UPDATE;
  ELSE
    SELECT coalesce(stock,0) INTO _cur FROM public.inventory_items WHERE id=_adj.item_id AND hospital_id=_adj.hospital_id FOR UPDATE;
  END IF;
  IF _cur IS NULL THEN RAISE EXCEPTION 'Item no longer exists'; END IF;

  PERFORM set_config('pharmacy.movement','adjustment',true);PERFORM set_config('pharmacy.source_table','stock_adjustments',true);PERFORM set_config('pharmacy.source_id',_adj.id::text,true);PERFORM set_config('pharmacy.reason',_adj.reason,true);
  _new := _cur + _delta;
  IF _new < 0 THEN RAISE EXCEPTION 'Insufficient stock: available %, requested %', _cur, _adj.quantity; END IF;

  IF _adj.source = 'medicine' THEN
    UPDATE public.medicines SET stock=_new, updated_at=now() WHERE id=_adj.item_id;
  ELSE
    UPDATE public.inventory_items SET stock=_new, updated_at=now() WHERE id=_adj.item_id;
  END IF;

  UPDATE public.stock_adjustments
    SET status='Approved', reviewed_by=_uid, reviewed_by_name=coalesce(_uname,''),
        reviewed_at=now(), review_notes=coalesce(_notes,''),
        stock_before=_cur, stock_after=_new
    WHERE id=_adj.id RETURNING * INTO _adj;

  RETURN to_jsonb(_adj);
END; $function$;

REVOKE ALL ON FUNCTION public.pharmacy_record_vendor_payment(uuid,uuid,jsonb,text,date,text,uuid), public.pharmacy_allocate_vendor_advance(uuid,uuid,numeric,uuid), public.pharmacy_create_purchase_return(uuid,jsonb,text,date,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pharmacy_record_vendor_payment(uuid,uuid,jsonb,text,date,text,uuid), public.pharmacy_allocate_vendor_advance(uuid,uuid,numeric,uuid), public.pharmacy_create_purchase_return(uuid,jsonb,text,date,uuid) TO authenticated;
-- Legacy supplier posting now fails closed instead of providing an unsafe bypass.
CREATE OR REPLACE FUNCTION public.record_vendor_payment(_vendor_id uuid,_bill_id uuid,_splits jsonb,_notes text DEFAULT NULL,_paid_on date DEFAULT NULL,_kind text DEFAULT 'payment') RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Use request-safe supplier settlement'; END $$;
CREATE OR REPLACE FUNCTION public.allocate_vendor_advance(_vendor_id uuid,_bill_id uuid,_amount numeric) RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Use request-safe supplier advance allocation'; END $$;
CREATE OR REPLACE FUNCTION public.create_purchase_return(_bill_id uuid,_items jsonb,_reason text DEFAULT NULL,_return_date date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Use request-safe supplier returns'; END $$;
CREATE TRIGGER pharmacy_vendor_payment_history BEFORE INSERT OR UPDATE OR DELETE ON public.vendor_payments FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_vendor_audit_history BEFORE INSERT OR UPDATE OR DELETE ON public.vendor_ledger_audit FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_purchase_line_history BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_bill_items FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_purchase_history BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_bills FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_purchase_return_history BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_returns FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_purchase_return_line_history BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_return_items FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();

-- ============ 1. SUPPLIER MASTER (extend existing vendors) ============
ALTER TABLE public.vendors
  ADD COLUMN IF NOT EXISTS contact_person text,
  ADD COLUMN IF NOT EXISTS mobile text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS payment_terms text NOT NULL DEFAULT 'Credit',
  ADD COLUMN IF NOT EXISTS credit_days integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS vendors_hospital_name_uniq
  ON public.vendors (hospital_id, lower(name));

-- ============ 2. PURCHASE BILL PAYABLE COLUMNS ============
ALTER TABLE public.purchase_bills
  ADD COLUMN IF NOT EXISTS vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS received_date date,
  ADD COLUMN IF NOT EXISTS po_number text,
  ADD COLUMN IF NOT EXISTS payment_terms text,
  ADD COLUMN IF NOT EXISTS credit_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS paid_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credit_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS outstanding_amount numeric NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS purchase_bills_vendor_id_idx ON public.purchase_bills (vendor_id);

-- ============ 3. VENDOR PAYMENTS (payable-side ledger) ============
CREATE TABLE IF NOT EXISTS public.vendor_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
  vendor_name text NOT NULL DEFAULT '',
  purchase_bill_id uuid REFERENCES public.purchase_bills(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'payment', -- payment | advance | advance_allocation | return_credit | reversal
  amount numeric NOT NULL DEFAULT 0,
  payment_mode text NOT NULL DEFAULT 'Cash',
  reference_no text,
  paid_on date NOT NULL DEFAULT CURRENT_DATE,
  notes text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vendor_payments_bill_idx ON public.vendor_payments (purchase_bill_id);
CREATE INDEX IF NOT EXISTS vendor_payments_vendor_idx ON public.vendor_payments (vendor_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_payments TO authenticated;
GRANT ALL ON public.vendor_payments TO service_role;
ALTER TABLE public.vendor_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vendor_payments_hospital_read" ON public.vendor_payments
  FOR SELECT TO authenticated USING (hospital_id = public.get_user_hospital_id(auth.uid()));
CREATE POLICY "vendor_payments_hospital_write" ON public.vendor_payments
  FOR INSERT TO authenticated WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));

-- ============ 4. PURCHASE RETURNS ============
CREATE TABLE IF NOT EXISTS public.purchase_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  purchase_bill_id uuid NOT NULL REFERENCES public.purchase_bills(id) ON DELETE RESTRICT,
  vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
  vendor_name text NOT NULL DEFAULT '',
  return_no text,
  return_date date NOT NULL DEFAULT CURRENT_DATE,
  reason text,
  total_value numeric NOT NULL DEFAULT 0,
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_return_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  purchase_return_id uuid NOT NULL REFERENCES public.purchase_returns(id) ON DELETE CASCADE,
  purchase_bill_item_id uuid REFERENCES public.purchase_bill_items(id) ON DELETE SET NULL,
  medicine_id uuid,
  medicine_name text NOT NULL,
  batch_no text,
  expiry_date date,
  quantity numeric NOT NULL DEFAULT 0,
  rate numeric NOT NULL DEFAULT 0,
  value numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_returns TO authenticated;
GRANT ALL ON public.purchase_returns TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_return_items TO authenticated;
GRANT ALL ON public.purchase_return_items TO service_role;
ALTER TABLE public.purchase_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_return_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "purchase_returns_hospital_read" ON public.purchase_returns
  FOR SELECT TO authenticated USING (hospital_id = public.get_user_hospital_id(auth.uid()));
CREATE POLICY "purchase_returns_hospital_write" ON public.purchase_returns
  FOR INSERT TO authenticated WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));
CREATE POLICY "purchase_return_items_hospital_read" ON public.purchase_return_items
  FOR SELECT TO authenticated USING (hospital_id = public.get_user_hospital_id(auth.uid()));
CREATE POLICY "purchase_return_items_hospital_write" ON public.purchase_return_items
  FOR INSERT TO authenticated WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));

-- ============ 5. AUDIT TRAIL ============
CREATE TABLE IF NOT EXISTS public.vendor_ledger_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  action text NOT NULL,
  reference_type text,
  reference_id uuid,
  reference_no text,
  vendor_id uuid,
  vendor_name text,
  amount numeric,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  performed_by uuid,
  performed_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.vendor_ledger_audit TO authenticated;
GRANT ALL ON public.vendor_ledger_audit TO service_role;
ALTER TABLE public.vendor_ledger_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vendor_audit_hospital_read" ON public.vendor_ledger_audit
  FOR SELECT TO authenticated USING (hospital_id = public.get_user_hospital_id(auth.uid()));
CREATE POLICY "vendor_audit_hospital_write" ON public.vendor_ledger_audit
  FOR INSERT TO authenticated WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));

-- ============ 6. HELPERS ============
CREATE OR REPLACE FUNCTION public.ensure_vendor(_hospital_id uuid, _name text, _gst text DEFAULT NULL, _contact text DEFAULT NULL, _address text DEFAULT NULL, _credit_days integer DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _id uuid; _clean text;
BEGIN
  _clean := NULLIF(trim(_name), '');
  IF _clean IS NULL THEN RETURN NULL; END IF;
  SELECT id INTO _id FROM public.vendors WHERE hospital_id = _hospital_id AND lower(name) = lower(_clean) LIMIT 1;
  IF _id IS NULL THEN
    INSERT INTO public.vendors (hospital_id, name, gst_no, contact, mobile, address, credit_days)
    VALUES (_hospital_id, _clean, NULLIF(_gst,''), NULLIF(_contact,''), NULLIF(_contact,''), NULLIF(_address,''), COALESCE(_credit_days, 30))
    RETURNING id INTO _id;
  ELSE
    UPDATE public.vendors SET
      gst_no = COALESCE(NULLIF(_gst,''), gst_no),
      contact = COALESCE(contact, NULLIF(_contact,'')),
      address = COALESCE(address, NULLIF(_address,'')),
      updated_at = now()
    WHERE id = _id;
  END IF;
  RETURN _id;
END; $$;

CREATE OR REPLACE FUNCTION public.recalc_purchase_bill_payable(_bill_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _total numeric; _paid numeric; _credit numeric; _out numeric; _due date; _status text;
BEGIN
  SELECT COALESCE(NULLIF(net_payable,0), total_amount, 0),
         COALESCE(due_date, bill_date + COALESCE(credit_days,0))
    INTO _total, _due
  FROM public.purchase_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT COALESCE(sum(amount),0) INTO _paid FROM public.vendor_payments
    WHERE purchase_bill_id = _bill_id AND kind IN ('payment','advance_allocation');
  SELECT COALESCE(sum(total_value),0) INTO _credit FROM public.purchase_returns
    WHERE purchase_bill_id = _bill_id;

  _out := GREATEST(ROUND(_total - _paid - _credit, 2), 0);

  IF _out <= 0.009 THEN _status := 'PAID';
  ELSIF _paid > 0 OR _credit > 0 THEN
    _status := CASE WHEN _due IS NOT NULL AND _due < CURRENT_DATE THEN 'OVERDUE' ELSE 'PARTIALLY PAID' END;
  ELSE
    _status := CASE WHEN _due IS NOT NULL AND _due < CURRENT_DATE THEN 'OVERDUE' ELSE 'UNPAID' END;
  END IF;

  UPDATE public.purchase_bills
  SET paid_amount = _paid, credit_amount = _credit, outstanding_amount = _out,
      due_date = _due, payment_status = _status, updated_at = now()
  WHERE id = _bill_id;
END; $$;

-- Keep due date derived from bill date + credit days
CREATE OR REPLACE FUNCTION public.purchase_bill_set_due_date()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.due_date IS NULL THEN
    NEW.due_date := NEW.bill_date + COALESCE(NEW.credit_days, 0);
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.outstanding_amount := GREATEST(COALESCE(NULLIF(NEW.net_payable,0), NEW.total_amount, 0) - COALESCE(NEW.paid_amount,0), 0);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_purchase_bill_due_date ON public.purchase_bills;
CREATE TRIGGER trg_purchase_bill_due_date
  BEFORE INSERT OR UPDATE OF bill_date, credit_days ON public.purchase_bills
  FOR EACH ROW EXECUTE FUNCTION public.purchase_bill_set_due_date();

-- ============ 7. RPC: RECORD VENDOR PAYMENT (split supported) ============
CREATE OR REPLACE FUNCTION public.record_vendor_payment(_vendor_id uuid, _bill_id uuid, _splits jsonb, _notes text DEFAULT NULL, _paid_on date DEFAULT NULL, _kind text DEFAULT 'payment')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _split jsonb; _amt numeric; _total numeric := 0; _vendor_name text := '';
  _bill_no text;
BEGIN
  _hospital_id := public.get_user_hospital_id(_user);
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  IF jsonb_typeof(_splits) <> 'array' OR jsonb_array_length(_splits) = 0 THEN
    RAISE EXCEPTION 'At least one payment line is required';
  END IF;

  SELECT full_name INTO _user_name FROM public.profiles WHERE id = _user;

  IF _bill_id IS NOT NULL THEN
    SELECT vendor, invoice_no, COALESCE(vendor_id, _vendor_id) INTO _vendor_name, _bill_no, _vendor_id
      FROM public.purchase_bills WHERE id = _bill_id AND hospital_id = _hospital_id;
    IF _bill_no IS NULL AND _vendor_name IS NULL THEN RAISE EXCEPTION 'Purchase invoice not found'; END IF;
  END IF;
  IF _vendor_id IS NOT NULL THEN
    SELECT name INTO _vendor_name FROM public.vendors WHERE id = _vendor_id;
  END IF;

  FOR _split IN SELECT * FROM jsonb_array_elements(_splits) LOOP
    _amt := ROUND(COALESCE(NULLIF(_split->>'amount','')::numeric, 0), 2);
    IF _amt <= 0 THEN CONTINUE; END IF;
    _total := _total + _amt;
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

  IF _total <= 0 THEN RAISE EXCEPTION 'Payment amount must be greater than zero'; END IF;

  IF _bill_id IS NOT NULL THEN PERFORM public.recalc_purchase_bill_payable(_bill_id); END IF;

  INSERT INTO public.vendor_ledger_audit (hospital_id, action, reference_type, reference_id, reference_no, vendor_id, vendor_name, amount, details, performed_by, performed_by_name)
  VALUES (_hospital_id,
    CASE WHEN _bill_id IS NULL THEN 'Advance Paid' ELSE 'Payment Added' END,
    CASE WHEN _bill_id IS NULL THEN 'vendor' ELSE 'purchase_bill' END,
    COALESCE(_bill_id, _vendor_id), _bill_no, _vendor_id, _vendor_name, _total,
    jsonb_build_object('splits', _splits, 'notes', _notes), _user, _user_name);

  RETURN (SELECT jsonb_build_object(
      'bill_id', _bill_id, 'paid_total', _total,
      'paid_amount', pb.paid_amount, 'outstanding', pb.outstanding_amount, 'status', pb.payment_status)
    FROM public.purchase_bills pb WHERE pb.id = _bill_id)
    || jsonb_build_object('recorded', _total);
END; $$;

-- ============ 8. RPC: PURCHASE RETURN ============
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

  SELECT full_name INTO _user_name FROM public.profiles WHERE id = _user;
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

-- ============ 9. RPC: ALLOCATE ADVANCE ============
CREATE OR REPLACE FUNCTION public.allocate_vendor_advance(_vendor_id uuid, _bill_id uuid, _amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _advance numeric; _allocated numeric; _remaining numeric; _out numeric; _vendor_name text; _bill_no text;
BEGIN
  _hospital_id := public.get_user_hospital_id(_user);
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  SELECT full_name INTO _user_name FROM public.profiles WHERE id = _user;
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

-- ============ 10. BACKFILL EXISTING BILLS ============
UPDATE public.vendors SET status = 'Active' WHERE status IS NULL;

UPDATE public.purchase_bills pb
SET vendor_id = public.ensure_vendor(pb.hospital_id, pb.vendor, pb.supplier_gst, pb.supplier_contact, pb.supplier_address, 30)
WHERE pb.vendor_id IS NULL AND NULLIF(trim(pb.vendor),'') IS NOT NULL;

UPDATE public.purchase_bills
SET due_date = COALESCE(due_date, bill_date + COALESCE(credit_days,0));

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.purchase_bills LOOP
    PERFORM public.recalc_purchase_bill_payable(r.id);
  END LOOP;
END $$;
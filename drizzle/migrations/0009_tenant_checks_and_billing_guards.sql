CREATE OR REPLACE FUNCTION public.user_in_hospital(_user_id uuid, _hospital_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND _hospital_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND hospital_id = _hospital_id)
    OR public.has_role(_user_id, 'super_admin'))
$$;
REVOKE ALL ON FUNCTION public.user_in_hospital(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_in_hospital(uuid, uuid) TO authenticated, service_role;

-- Day Care: mark bill paid
CREATE OR REPLACE FUNCTION public.daycare_mark_bill_paid(_bill_id uuid, _payment_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare _bill public.daycare_bills%rowtype;
begin
  select * into _bill from public.daycare_bills where id = _bill_id for update;
  if not found then raise exception 'Bill not found'; end if;
  if not public.user_in_hospital(auth.uid(), _bill.hospital_id) then raise exception 'Not allowed'; end if;
  if _bill.payment_status = 'Paid' then
    return jsonb_build_object('success', true, 'already_paid', true);
  end if;
  update public.daycare_case_items set bill_id = _bill_id
   where session_id = _bill.session_id and bill_id is null and item_type <> 'investigation';
  update public.daycare_bills
     set payment_status = 'Paid', payment_mode = _payment_mode, amount_paid = grand_total,
         collected_at = now(), collected_by = auth.uid(),
         collected_by_name = coalesce((select full_name from public.profiles where user_id = auth.uid()), collected_by_name)
   where id = _bill_id;
  return jsonb_build_object('success', true, 'bill_id', _bill_id);
end $function$;

-- Day Care: collect payment
CREATE OR REPLACE FUNCTION public.daycare_collect_payment(_bill_id uuid, _payments jsonb, _client_txn_id text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  b public.daycare_bills%ROWTYPE; v_new numeric := 0; v_paid numeric; v_balance numeric; v_status text;
  v_name text; v_uid uuid := auth.uid(); v_entries jsonb := '[]'::jsonb; p jsonb;
BEGIN
  SELECT * INTO b FROM public.daycare_bills WHERE id = _bill_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bill not found'; END IF;
  IF NOT public.user_in_hospital(v_uid, b.hospital_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _client_txn_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(b.payments, '[]'::jsonb)) e WHERE e->>'txn_id' = _client_txn_id
  ) THEN
    RETURN jsonb_build_object('duplicate', true, 'amount_paid', b.amount_paid, 'payment_status', b.payment_status);
  END IF;
  SELECT full_name INTO v_name FROM public.profiles WHERE user_id = v_uid;
  FOR p IN SELECT * FROM jsonb_array_elements(COALESCE(_payments, '[]'::jsonb)) LOOP
    IF COALESCE((p->>'amount')::numeric, 0) > 0 THEN
      v_new := v_new + (p->>'amount')::numeric;
      v_entries := v_entries || jsonb_build_object('mode', COALESCE(p->>'mode', 'Cash'), 'amount', (p->>'amount')::numeric,
        'reference', COALESCE(p->>'reference', ''), 'at', now(), 'by', v_uid, 'by_name', COALESCE(v_name, 'Staff'), 'txn_id', _client_txn_id);
    END IF;
  END LOOP;
  IF v_new <= 0 THEN RAISE EXCEPTION 'Enter a payment amount'; END IF;
  v_paid := ROUND(COALESCE(b.amount_paid, 0) + v_new, 2);
  IF v_paid > ROUND(b.grand_total, 2) + 0.01 THEN
    RAISE EXCEPTION 'Overpayment blocked: balance is only %', ROUND(b.grand_total - COALESCE(b.amount_paid,0), 2);
  END IF;
  v_balance := ROUND(b.grand_total - v_paid, 2);
  v_status := CASE WHEN v_balance <= 0.01 THEN 'Paid' WHEN v_paid > 0 THEN 'Partial' ELSE 'Pending' END;
  UPDATE public.daycare_bills
  SET payments = COALESCE(payments, '[]'::jsonb) || v_entries, amount_paid = v_paid, payment_status = v_status,
      payment_mode = (SELECT string_agg(DISTINCT x->>'mode', ' + ') FROM jsonb_array_elements(COALESCE(b.payments, '[]'::jsonb) || v_entries) x),
      collected_by = COALESCE(collected_by, v_uid), collected_by_name = COALESCE(collected_by_name, v_name), collected_at = now()
  WHERE id = _bill_id;
  IF v_status = 'Paid' THEN
    UPDATE public.daycare_case_items SET bill_id = _bill_id
     WHERE session_id = b.session_id AND bill_id IS NULL AND item_type <> 'investigation';
  END IF;
  RETURN jsonb_build_object('amount_paid', v_paid, 'balance', GREATEST(v_balance, 0), 'payment_status', v_status, 'bill_id', _bill_id);
END; $function$;

-- Prescriptions: accept
CREATE OR REPLACE FUNCTION public.accept_prescription_order(_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _order public.prescription_orders%ROWTYPE;
BEGIN
  SELECT * INTO _order FROM public.prescription_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT public.user_in_hospital(auth.uid(), _order.hospital_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _order.status = 'Pending' THEN
    UPDATE public.prescription_orders SET status = 'Accepted', accepted_at = now(), accepted_by = auth.uid() WHERE id = _order_id;
    RETURN jsonb_build_object('order_id', _order_id, 'status', 'Accepted', 'changed', true);
  END IF;
  RETURN jsonb_build_object('order_id', _order_id, 'status', _order.status, 'changed', false);
END; $function$;

-- Prescriptions: dispense
CREATE OR REPLACE FUNCTION public.complete_prescription_order(_order_id uuid, _pharmacy_order_id uuid DEFAULT NULL::uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _order public.prescription_orders%ROWTYPE; _who text := '';
BEGIN
  SELECT * INTO _order FROM public.prescription_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Prescription order not found'; END IF;
  IF NOT public.user_in_hospital(auth.uid(), _order.hospital_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _pharmacy_order_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.pharmacy_orders WHERE id = _pharmacy_order_id AND hospital_id = _order.hospital_id
  ) THEN RAISE EXCEPTION 'Pharmacy order not found'; END IF;
  IF _order.status IN ('Dispensed', 'Completed', 'Cancelled') THEN
    RETURN jsonb_build_object('order_id', _order.id, 'status', _order.status, 'changed', false);
  END IF;
  SELECT COALESCE(full_name, '') INTO _who FROM public.profiles WHERE id = auth.uid();
  UPDATE public.prescription_orders
     SET status = 'Dispensed', dispensed_at = COALESCE(dispensed_at, now()), completed_at = now(),
         dispensed_by = auth.uid(), dispensed_by_name = COALESCE(NULLIF(_who, ''), dispensed_by_name, ''),
         pharmacy_order_id = COALESCE(_pharmacy_order_id, pharmacy_order_id)
   WHERE id = _order_id;
  UPDATE public.prescription_order_items SET quantity_dispensed = quantity
   WHERE order_id = _order_id AND COALESCE(status, 'Pending') <> 'Cancelled';
  RETURN jsonb_build_object('order_id', _order.id, 'status', 'Dispensed', 'changed', true);
END; $function$;

-- Vendor advance: scope vendor and payments to caller's hospital
CREATE OR REPLACE FUNCTION public.allocate_vendor_advance(_vendor_id uuid, _bill_id uuid, _amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _hospital_id uuid; _user uuid := auth.uid(); _user_name text;
  _advance numeric; _allocated numeric; _remaining numeric; _out numeric; _vendor_name text; _bill_no text;
BEGIN
  _hospital_id := public.get_user_hospital_id(_user);
  IF _hospital_id IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  SELECT full_name INTO _user_name FROM public.profiles WHERE user_id = _user;
  SELECT name INTO _vendor_name FROM public.vendors WHERE id = _vendor_id AND hospital_id = _hospital_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vendor not found'; END IF;
  SELECT COALESCE(sum(amount),0) INTO _advance FROM public.vendor_payments
    WHERE vendor_id = _vendor_id AND hospital_id = _hospital_id AND kind = 'advance';
  SELECT COALESCE(sum(amount),0) INTO _allocated FROM public.vendor_payments
    WHERE vendor_id = _vendor_id AND hospital_id = _hospital_id AND kind = 'advance_allocation';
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
END; $function$;

-- Day Care bills: direct client writes can never set payment state or arbitrary totals
CREATE OR REPLACE FUNCTION public.daycare_bills_guard_client_write()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  NEW.discount := GREATEST(COALESCE(NEW.discount, 0), 0);
  NEW.tax := GREATEST(COALESCE(NEW.tax, 0), 0);
  IF TG_OP = 'INSERT' THEN
    NEW.payment_status := 'Pending'; NEW.amount_paid := 0; NEW.payments := '[]'::jsonb;
    NEW.payment_mode := NULL; NEW.collected_by := NULL; NEW.collected_by_name := NULL; NEW.collected_at := NULL;
    NEW.subtotal := 0; NEW.grand_total := 0;  -- recomputed from bill items
    RETURN NEW;
  END IF;
  IF OLD.payment_status = 'Paid' THEN RAISE EXCEPTION 'Paid bills cannot be edited'; END IF;
  NEW.payment_status := OLD.payment_status; NEW.amount_paid := OLD.amount_paid; NEW.payments := OLD.payments;
  NEW.payment_mode := OLD.payment_mode; NEW.collected_by := OLD.collected_by;
  NEW.collected_by_name := OLD.collected_by_name; NEW.collected_at := OLD.collected_at;
  NEW.hospital_id := OLD.hospital_id; NEW.session_id := OLD.session_id;
  NEW.subtotal := OLD.subtotal;
  NEW.grand_total := GREATEST(0, ROUND(OLD.subtotal - NEW.discount + NEW.tax, 2));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_daycare_bills_guard_client_write ON public.daycare_bills;
CREATE TRIGGER trg_daycare_bills_guard_client_write BEFORE INSERT OR UPDATE ON public.daycare_bills
  FOR EACH ROW EXECUTE FUNCTION public.daycare_bills_guard_client_write();

CREATE OR REPLACE FUNCTION public.daycare_bill_items_guard_client_write()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE _status text; _bid uuid := COALESCE(NEW.bill_id, OLD.bill_id);
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN COALESCE(NEW, OLD); END IF;
  SELECT payment_status INTO _status FROM public.daycare_bills WHERE id = _bid;
  IF _status = 'Paid' THEN RAISE EXCEPTION 'Paid bills cannot be edited'; END IF;
  IF TG_OP <> 'DELETE' THEN
    NEW.qty := GREATEST(COALESCE(NEW.qty, 0), 0);
    NEW.unit_price := GREATEST(COALESCE(NEW.unit_price, 0), 0);
    NEW.total := ROUND(NEW.qty * NEW.unit_price, 2);
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS trg_daycare_bill_items_guard_client_write ON public.daycare_bill_items;
CREATE TRIGGER trg_daycare_bill_items_guard_client_write BEFORE INSERT OR UPDATE OR DELETE ON public.daycare_bill_items
  FOR EACH ROW EXECUTE FUNCTION public.daycare_bill_items_guard_client_write();

CREATE OR REPLACE FUNCTION public.daycare_bill_items_recompute_bill()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _bid uuid := COALESCE(NEW.bill_id, OLD.bill_id); _sub numeric;
BEGIN
  IF session_user IS NULL OR current_setting('request.jwt.claim.role', true) IS NULL
     AND current_setting('request.jwt.claims', true) IS NULL THEN RETURN NULL; END IF;
  SELECT COALESCE(SUM(total), 0) INTO _sub FROM public.daycare_bill_items WHERE bill_id = _bid;
  UPDATE public.daycare_bills
     SET subtotal = _sub, grand_total = GREATEST(0, ROUND(_sub - COALESCE(discount, 0) + COALESCE(tax, 0), 2))
   WHERE id = _bid AND COALESCE(payment_status, 'Pending') <> 'Paid';
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.daycare_bill_items_recompute_bill() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_daycare_bill_items_recompute_bill ON public.daycare_bill_items;
CREATE TRIGGER trg_daycare_bill_items_recompute_bill AFTER INSERT OR UPDATE OR DELETE ON public.daycare_bill_items
  FOR EACH ROW EXECUTE FUNCTION public.daycare_bill_items_recompute_bill();

-- Billing master: only hospital administrators may change tariffs
DROP POLICY IF EXISTS "Hospital staff manage their billing master" ON public.billing_master;
CREATE POLICY "Hospital staff read their billing master" ON public.billing_master
  FOR SELECT TO authenticated USING (hospital_id = public.get_user_hospital_id(auth.uid()));
CREATE POLICY "Hospital admins manage their billing master" ON public.billing_master
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.hospital_id = billing_master.hospital_id AND ur.role = 'hospital_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.hospital_id = billing_master.hospital_id AND ur.role = 'hospital_admin'));
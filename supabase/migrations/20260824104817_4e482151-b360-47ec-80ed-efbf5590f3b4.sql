-- ═══════════ IPD BILLING ═══════════

CREATE TABLE public.ipd_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  admission_id uuid NOT NULL UNIQUE REFERENCES public.ipd_admissions(id) ON DELETE CASCADE,
  bill_no text,
  status text NOT NULL DEFAULT 'DRAFT',
  gross_total numeric NOT NULL DEFAULT 0,
  discount_type text,
  discount_value numeric NOT NULL DEFAULT 0,
  discount_amount numeric NOT NULL DEFAULT 0,
  discount_reason text,
  discount_by uuid,
  discount_by_name text,
  discount_approved_by text,
  discount_at timestamptz,
  tax_rate numeric NOT NULL DEFAULT 0,
  tax_amount numeric NOT NULL DEFAULT 0,
  net_total numeric NOT NULL DEFAULT 0,
  advance_total numeric NOT NULL DEFAULT 0,
  paid_total numeric NOT NULL DEFAULT 0,
  balance_due numeric NOT NULL DEFAULT 0,
  refund_due numeric NOT NULL DEFAULT 0,
  notes text,
  finalized_at timestamptz,
  finalized_by uuid,
  finalized_by_name text,
  cancelled_at timestamptz,
  cancel_reason text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.ipd_bills TO authenticated;
GRANT ALL ON public.ipd_bills TO service_role;
ALTER TABLE public.ipd_bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Hospital staff read ipd bills" ON public.ipd_bills
  FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE TABLE public.ipd_bill_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.ipd_bills(id) ON DELETE CASCADE,
  hospital_id uuid NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  source_module text NOT NULL DEFAULT 'Billing',
  source_ref_table text,
  source_ref_id text,
  quantity numeric NOT NULL DEFAULT 1,
  unit_price numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  tax_rate numeric NOT NULL DEFAULT 0,
  tax_amount numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  is_custom boolean NOT NULL DEFAULT false,
  note text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancel_reason text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ipd_bill_items_source_uniq
  ON public.ipd_bill_items (bill_id, source_ref_table, source_ref_id)
  WHERE source_ref_id IS NOT NULL;
CREATE INDEX ipd_bill_items_bill_idx ON public.ipd_bill_items (bill_id);

GRANT SELECT ON public.ipd_bill_items TO authenticated;
GRANT ALL ON public.ipd_bill_items TO service_role;
ALTER TABLE public.ipd_bill_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Hospital staff read ipd bill items" ON public.ipd_bill_items
  FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE TABLE public.ipd_bill_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.ipd_bills(id) ON DELETE CASCADE,
  hospital_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'payment',
  amount numeric NOT NULL,
  payment_mode text NOT NULL,
  reference_no text,
  notes text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  received_by uuid,
  received_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ipd_bill_payments_bill_idx ON public.ipd_bill_payments (bill_id);
GRANT SELECT ON public.ipd_bill_payments TO authenticated;
GRANT ALL ON public.ipd_bill_payments TO service_role;
ALTER TABLE public.ipd_bill_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Hospital staff read ipd bill payments" ON public.ipd_bill_payments
  FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE TABLE public.ipd_bill_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.ipd_bills(id) ON DELETE CASCADE,
  hospital_id uuid NOT NULL,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id uuid,
  actor_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ipd_bill_audit_bill_idx ON public.ipd_bill_audit (bill_id);
GRANT SELECT ON public.ipd_bill_audit TO authenticated;
GRANT ALL ON public.ipd_bill_audit TO service_role;
ALTER TABLE public.ipd_bill_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Hospital staff read ipd bill audit" ON public.ipd_bill_audit
  FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER ipd_bills_updated_at BEFORE UPDATE ON public.ipd_bills
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ─── helpers ───

CREATE OR REPLACE FUNCTION public.ipd_actor_name()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT full_name FROM public.profiles WHERE user_id = auth.uid() LIMIT 1),
                  (SELECT full_name FROM public.profiles WHERE id = auth.uid() LIMIT 1), 'Staff')
$$;

CREATE OR REPLACE FUNCTION public.ipd_bill_log(_bill_id uuid, _hospital_id uuid, _action text, _details jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.ipd_bill_audit (bill_id, hospital_id, action, details, actor_id, actor_name)
  VALUES (_bill_id, _hospital_id, _action, COALESCE(_details, '{}'::jsonb), auth.uid(), public.ipd_actor_name());
$$;

CREATE OR REPLACE FUNCTION public.ipd_bill_recalc(_bill_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.ipd_bills;
  v_gross numeric := 0; v_disc numeric := 0; v_tax numeric := 0;
  v_net numeric := 0; v_adv numeric := 0; v_paid numeric := 0;
  v_bal numeric := 0; v_refund numeric := 0; v_status text;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;

  SELECT COALESCE(SUM(total), 0) INTO v_gross
    FROM public.ipd_bill_items WHERE bill_id = _bill_id AND cancelled_at IS NULL;

  IF b.discount_type = 'percent' THEN
    v_disc := ROUND(v_gross * LEAST(GREATEST(COALESCE(b.discount_value, 0), 0), 100) / 100.0, 2);
  ELSE
    v_disc := LEAST(GREATEST(COALESCE(b.discount_value, 0), 0), v_gross);
  END IF;

  v_tax := ROUND(GREATEST(v_gross - v_disc, 0) * COALESCE(b.tax_rate, 0) / 100.0, 2);
  v_net := GREATEST(v_gross - v_disc, 0) + v_tax;

  SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'advance'), 0),
         COALESCE(SUM(amount) FILTER (WHERE kind = 'payment'), 0)
    INTO v_adv, v_paid
    FROM public.ipd_bill_payments WHERE bill_id = _bill_id;

  v_bal := v_net - v_adv - v_paid;
  v_refund := GREATEST(-v_bal, 0);
  v_bal := GREATEST(v_bal, 0);

  IF b.status = 'CANCELLED' THEN
    v_status := 'CANCELLED';
  ELSIF v_bal <= 0.009 AND (v_adv + v_paid) > 0 THEN
    v_status := 'PAID';
  ELSIF (v_adv + v_paid) > 0 THEN
    v_status := 'PARTIALLY PAID';
  ELSIF b.finalized_at IS NOT NULL THEN
    v_status := 'PARTIALLY PAID';
  ELSE
    v_status := 'DRAFT';
  END IF;

  IF b.finalized_at IS NULL AND b.status <> 'CANCELLED' AND (v_adv + v_paid) = 0 THEN
    v_status := 'DRAFT';
  END IF;

  UPDATE public.ipd_bills SET
    gross_total = v_gross, discount_amount = v_disc, tax_amount = v_tax,
    net_total = v_net, advance_total = v_adv, paid_total = v_paid,
    balance_due = v_bal, refund_due = v_refund, status = v_status
  WHERE id = _bill_id;

  RETURN jsonb_build_object('success', true, 'gross', v_gross, 'discount', v_disc, 'tax', v_tax,
    'net', v_net, 'advance', v_adv, 'paid', v_paid, 'balance', v_bal, 'refund', v_refund, 'status', v_status);
END;
$$;

-- ─── get or create the running bill ───
CREATE OR REPLACE FUNCTION public.ipd_bill_get_or_create(_admission_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_hid uuid; v_bill public.ipd_bills; v_seq int;
BEGIN
  SELECT hospital_id INTO v_hid FROM public.ipd_admissions WHERE id = _admission_id;
  IF v_hid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'Admission not found'); END IF;
  IF v_hid <> public.get_user_hospital_id(auth.uid()) AND NOT public.has_role(auth.uid(), 'super_admin') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed');
  END IF;

  SELECT * INTO v_bill FROM public.ipd_bills WHERE admission_id = _admission_id;
  IF NOT FOUND THEN
    SELECT COUNT(*) + 1 INTO v_seq FROM public.ipd_bills WHERE hospital_id = v_hid;
    INSERT INTO public.ipd_bills (hospital_id, admission_id, bill_no, created_by, created_by_name)
    VALUES (v_hid, _admission_id, 'IPB-' || to_char(now(), 'YYYYMM') || '-' || lpad(v_seq::text, 4, '0'),
            auth.uid(), public.ipd_actor_name())
    RETURNING * INTO v_bill;
    PERFORM public.ipd_bill_log(v_bill.id, v_hid, 'BILL_CREATED', jsonb_build_object('admission_id', _admission_id));
  END IF;

  RETURN jsonb_build_object('success', true, 'bill_id', v_bill.id);
END;
$$;

-- ─── sync module-generated charges (snapshot insert only, never updates existing) ───
CREATE OR REPLACE FUNCTION public.ipd_bill_sync_charges(_bill_id uuid, _items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills; it jsonb; v_added int := 0;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed');
  END IF;
  IF b.finalized_at IS NOT NULL OR b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', true, 'locked', true, 'added', 0);
  END IF;

  FOR it IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb)) LOOP
    INSERT INTO public.ipd_bill_items (
      bill_id, hospital_id, category, description, source_module, source_ref_table, source_ref_id,
      quantity, unit_price, discount, tax_rate, tax_amount, total, occurred_at, created_by, created_by_name)
    VALUES (
      _bill_id, b.hospital_id,
      COALESCE(it->>'category', 'Other'),
      COALESCE(it->>'description', 'Charge'),
      COALESCE(it->>'source_module', 'IPD'),
      it->>'source_ref_table', it->>'source_ref_id',
      COALESCE((it->>'quantity')::numeric, 1),
      COALESCE((it->>'unit_price')::numeric, 0),
      COALESCE((it->>'discount')::numeric, 0),
      COALESCE((it->>'tax_rate')::numeric, 0),
      COALESCE((it->>'tax_amount')::numeric, 0),
      COALESCE((it->>'total')::numeric, 0),
      COALESCE((it->>'occurred_at')::timestamptz, now()),
      auth.uid(), public.ipd_actor_name())
    ON CONFLICT (bill_id, source_ref_table, source_ref_id) DO NOTHING;
    IF FOUND THEN v_added := v_added + 1; END IF;
  END LOOP;

  IF v_added > 0 THEN
    PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'CHARGES_SYNCED', jsonb_build_object('added', v_added));
  END IF;
  PERFORM public.ipd_bill_recalc(_bill_id);
  RETURN jsonb_build_object('success', true, 'added', v_added);
END;
$$;

-- ─── custom charge ───
CREATE OR REPLACE FUNCTION public.ipd_bill_add_custom_item(
  _bill_id uuid, _category text, _description text, _quantity numeric, _unit_price numeric, _note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills; v_total numeric; v_id uuid;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.finalized_at IS NOT NULL OR b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is locked'); END IF;
  IF COALESCE(_quantity, 0) <= 0 OR COALESCE(_unit_price, 0) < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid quantity or rate'); END IF;

  v_total := ROUND(_quantity * _unit_price, 2);
  INSERT INTO public.ipd_bill_items (bill_id, hospital_id, category, description, source_module,
    quantity, unit_price, total, is_custom, note, created_by, created_by_name)
  VALUES (_bill_id, b.hospital_id, COALESCE(_category, 'Other Charges'), _description, 'Billing',
    _quantity, _unit_price, v_total, true, _note, auth.uid(), public.ipd_actor_name())
  RETURNING id INTO v_id;

  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'CUSTOM_CHARGE_ADDED',
    jsonb_build_object('item_id', v_id, 'description', _description, 'total', v_total, 'note', _note));
  PERFORM public.ipd_bill_recalc(_bill_id);
  RETURN jsonb_build_object('success', true, 'item_id', v_id);
END;
$$;

-- ─── remove (soft cancel) a charge, draft only ───
CREATE OR REPLACE FUNCTION public.ipd_bill_remove_item(_item_id uuid, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills; it public.ipd_bill_items;
BEGIN
  SELECT * INTO it FROM public.ipd_bill_items WHERE id = _item_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Item not found'); END IF;
  SELECT * INTO b FROM public.ipd_bills WHERE id = it.bill_id;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.finalized_at IS NOT NULL OR b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is locked'); END IF;

  UPDATE public.ipd_bill_items SET cancelled_at = now(), cancel_reason = _reason WHERE id = _item_id;
  PERFORM public.ipd_bill_log(b.id, b.hospital_id, 'CHARGE_REMOVED',
    jsonb_build_object('item_id', _item_id, 'description', it.description, 'total', it.total, 'reason', _reason));
  PERFORM public.ipd_bill_recalc(b.id);
  RETURN jsonb_build_object('success', true);
END;
$$;

-- ─── discount ───
CREATE OR REPLACE FUNCTION public.ipd_bill_set_discount(
  _bill_id uuid, _type text, _value numeric, _reason text, _approved_by text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills; v_gross numeric;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.finalized_at IS NOT NULL OR b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is locked'); END IF;
  IF _type NOT IN ('percent', 'amount') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid discount type'); END IF;

  SELECT COALESCE(SUM(total), 0) INTO v_gross FROM public.ipd_bill_items
    WHERE bill_id = _bill_id AND cancelled_at IS NULL;

  IF _type = 'percent' AND (_value < 0 OR _value > 100) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Percentage must be between 0 and 100'); END IF;
  IF _type = 'amount' AND (_value < 0 OR _value > v_gross) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Discount cannot exceed the bill amount'); END IF;

  UPDATE public.ipd_bills SET discount_type = _type, discount_value = _value, discount_reason = _reason,
    discount_approved_by = _approved_by, discount_by = auth.uid(),
    discount_by_name = public.ipd_actor_name(), discount_at = now()
  WHERE id = _bill_id;

  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'DISCOUNT_APPLIED',
    jsonb_build_object('type', _type, 'value', _value, 'reason', _reason, 'approved_by', _approved_by));
  RETURN public.ipd_bill_recalc(_bill_id);
END;
$$;

-- ─── payments / advances ───
CREATE OR REPLACE FUNCTION public.ipd_bill_add_payment(
  _bill_id uuid, _kind text, _splits jsonb, _allow_excess boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills; sp jsonb; v_sum numeric := 0; v_kind text;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is cancelled'); END IF;

  v_kind := CASE WHEN _kind = 'advance' THEN 'advance' ELSE 'payment' END;

  SELECT COALESCE(SUM((x->>'amount')::numeric), 0) INTO v_sum
    FROM jsonb_array_elements(COALESCE(_splits, '[]'::jsonb)) x;
  IF v_sum <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'Enter a payment amount'); END IF;

  IF v_kind = 'payment' AND NOT COALESCE(_allow_excess, false) AND v_sum > COALESCE(b.balance_due, 0) + 0.009 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payment exceeds the outstanding balance');
  END IF;

  FOR sp IN SELECT * FROM jsonb_array_elements(_splits) LOOP
    IF COALESCE((sp->>'amount')::numeric, 0) > 0 THEN
      INSERT INTO public.ipd_bill_payments (bill_id, hospital_id, kind, amount, payment_mode, reference_no, notes, paid_at, received_by, received_by_name)
      VALUES (_bill_id, b.hospital_id, v_kind, (sp->>'amount')::numeric,
              COALESCE(sp->>'mode', 'Cash'), NULLIF(sp->>'reference_no', ''), NULLIF(sp->>'notes', ''),
              COALESCE((sp->>'paid_at')::timestamptz, now()), auth.uid(), public.ipd_actor_name());
    END IF;
  END LOOP;

  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id,
    CASE WHEN v_kind = 'advance' THEN 'ADVANCE_RECEIVED' ELSE 'PAYMENT_RECEIVED' END,
    jsonb_build_object('amount', v_sum, 'splits', _splits));
  RETURN public.ipd_bill_recalc(_bill_id);
END;
$$;

-- ─── finalize / cancel ───
CREATE OR REPLACE FUNCTION public.ipd_bill_finalize(_bill_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.finalized_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is already finalized'); END IF;
  IF b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is cancelled'); END IF;

  UPDATE public.ipd_bills SET finalized_at = now(), finalized_by = auth.uid(),
    finalized_by_name = public.ipd_actor_name() WHERE id = _bill_id;
  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'BILL_FINALIZED', jsonb_build_object('net_total', b.net_total));
  RETURN public.ipd_bill_recalc(_bill_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.ipd_bill_cancel(_bill_id uuid, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF COALESCE(_reason, '') = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cancellation reason is required'); END IF;

  UPDATE public.ipd_bills SET status = 'CANCELLED', cancelled_at = now(), cancel_reason = _reason WHERE id = _bill_id;
  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'BILL_CANCELLED', jsonb_build_object('reason', _reason));
  RETURN jsonb_build_object('success', true, 'status', 'CANCELLED');
END;
$$;

-- ─── tax configuration (hospital level, defaults to 0) ───
CREATE OR REPLACE FUNCTION public.ipd_bill_set_tax(_bill_id uuid, _tax_rate numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.finalized_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is locked'); END IF;
  UPDATE public.ipd_bills SET tax_rate = GREATEST(COALESCE(_tax_rate, 0), 0) WHERE id = _bill_id;
  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'TAX_UPDATED', jsonb_build_object('tax_rate', _tax_rate));
  RETURN public.ipd_bill_recalc(_bill_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ipd_bill_recalc(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.ipd_bill_log(uuid, uuid, text, jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION public.ipd_actor_name() FROM anon;
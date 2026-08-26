CREATE OR REPLACE FUNCTION public.ipd_bill_add_service_item(
  _bill_id uuid, _master_id uuid, _quantity numeric DEFAULT 1,
  _service_date timestamptz DEFAULT NULL, _note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _bill public.ipd_bills%ROWTYPE;
  _m public.billing_master%ROWTYPE;
  _qty numeric := GREATEST(COALESCE(_quantity, 1), 0.0001);
  _item_id uuid;
  _on date := COALESCE(_service_date::date, CURRENT_DATE);
BEGIN
  SELECT * INTO _bill FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill not found');
  END IF;
  IF _bill.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed');
  END IF;
  IF _bill.status IN ('PAID', 'CANCELLED') OR _bill.finalized_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is finalized and cannot be modified');
  END IF;

  SELECT * INTO _m FROM public.billing_master WHERE id = _master_id AND hospital_id = _bill.hospital_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Billing master service not found');
  END IF;
  IF NOT _m.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'Service is inactive and cannot be billed');
  END IF;
  IF (_m.effective_from IS NOT NULL AND _m.effective_from > _on)
     OR (_m.effective_to IS NOT NULL AND _m.effective_to < _on) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Service tariff is not effective on this date');
  END IF;

  _item_id := gen_random_uuid();

  INSERT INTO public.ipd_bill_items (
    id, bill_id, hospital_id, admission_id, category, description,
    source_module, source_ref_table, source_ref_id, billing_master_id, item_code,
    quantity, unit_price, discount, tax_rate, tax_amount, total,
    is_custom, note, occurred_at, created_by, created_by_name
  ) VALUES (
    _item_id, _bill_id, _bill.hospital_id, _bill.admission_id, _m.category, _m.name,
    'BILLING', 'billing_master', _master_id::text || ':' || _item_id::text, _m.id, _m.code,
    _qty, _m.default_rate, 0, _m.tax_rate,
    ROUND(_qty * _m.default_rate * COALESCE(_m.tax_rate, 0) / 100.0, 2),
    ROUND(_qty * _m.default_rate, 2),
    false, _note, COALESCE(_service_date, now()), auth.uid(),
    (SELECT full_name FROM public.profiles WHERE id = auth.uid())
  );

  PERFORM public.ipd_bill_recalc(_bill_id);
  PERFORM public.ipd_bill_log(
    _bill_id,
    _bill.hospital_id,
    'service_added'::text,
    jsonb_build_object('service', _m.name, 'code', _m.code, 'quantity', _qty, 'rate', _m.default_rate)
  );

  RETURN jsonb_build_object('success', true, 'item_id', _item_id);
END;
$$;

REVOKE ALL ON FUNCTION public.ipd_bill_add_service_item(uuid, uuid, numeric, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_add_service_item(uuid, uuid, numeric, timestamptz, text) TO authenticated;
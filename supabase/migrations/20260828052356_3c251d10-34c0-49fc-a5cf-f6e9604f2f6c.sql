
CREATE OR REPLACE FUNCTION public.ipd_bill_sync_charges(
  _bill_id uuid, _items jsonb, _settlements jsonb, _sources text[] DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  b public.ipd_bills;
  v_patient_id uuid;
  it jsonb; sp jsonb;
  v_added int := 0; v_settled int := 0; v_retired int := 0;
  v_keys text[] := ARRAY[]::text[];
  v_pay_refs text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed');
  END IF;
  IF b.finalized_at IS NOT NULL OR b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', true, 'locked', true, 'added', 0, 'settled', 0, 'retired', 0);
  END IF;

  SELECT patient_id INTO v_patient_id
  FROM public.ipd_admissions
  WHERE id = b.admission_id AND hospital_id = b.hospital_id;

  FOR it IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb)) LOOP
    IF NULLIF(btrim(it->>'source_module'), '') IS NULL
       OR NULLIF(btrim(it->>'source_ref_table'), '') IS NULL
       OR NULLIF(btrim(it->>'source_ref_id'), '') IS NULL THEN
      RAISE EXCEPTION 'Imported IPD charge is missing source identity (module, table, or transaction ID): %', it;
    END IF;

    v_keys := v_keys || (btrim(it->>'source_module') || '|' || btrim(it->>'source_ref_table') || '|' || btrim(it->>'source_ref_id'));

    INSERT INTO public.ipd_bill_items (
      bill_id, admission_id, patient_id, hospital_id, category, description,
      source_module, source_ref_table, source_ref_id,
      quantity, unit_price, discount, tax_rate, tax_amount, total, occurred_at,
      created_by, created_by_name)
    VALUES (
      _bill_id, b.admission_id, v_patient_id, b.hospital_id,
      COALESCE(NULLIF(btrim(it->>'category'), ''), 'Other Charges'),
      COALESCE(NULLIF(btrim(it->>'description'), ''), 'Charge'),
      btrim(it->>'source_module'), btrim(it->>'source_ref_table'), btrim(it->>'source_ref_id'),
      COALESCE((it->>'quantity')::numeric, 1),
      COALESCE((it->>'unit_price')::numeric, 0),
      COALESCE((it->>'discount')::numeric, 0),
      COALESCE((it->>'tax_rate')::numeric, 0),
      COALESCE((it->>'tax_amount')::numeric, 0),
      COALESCE((it->>'total')::numeric, 0),
      COALESCE((it->>'occurred_at')::timestamptz, now()),
      auth.uid(), public.ipd_actor_name())
    ON CONFLICT (bill_id, source_module, source_ref_table, source_ref_id) DO NOTHING;
    IF FOUND THEN v_added := v_added + 1; END IF;
  END LOOP;

  -- Retire imported charges whose source record no longer exists (cancelled lab
  -- order, cancelled pharmacy order, removed surgical case…). _sources lists the
  -- source record types actually re-read in this run, so a partial refresh can
  -- never retire charges from a module that was not refreshed. Manual / custom
  -- charges are never touched.
  IF _sources IS NOT NULL AND array_length(_sources, 1) > 0 THEN
    WITH retired AS (
      UPDATE public.ipd_bill_items i
         SET cancelled_at = now(),
             cancel_reason = 'Source transaction cancelled or removed in ' || COALESCE(i.source_module, 'source module'),
             cancelled_by_name = public.ipd_actor_name()
       WHERE i.bill_id = _bill_id
         AND i.cancelled_at IS NULL
         AND COALESCE(i.is_custom, false) = false
         AND i.source_ref_id IS NOT NULL
         AND i.source_ref_table = ANY(_sources)
         AND (i.source_module || '|' || i.source_ref_table || '|' || i.source_ref_id) <> ALL(v_keys)
      RETURNING i.id
    )
    SELECT count(*) INTO v_retired FROM retired;
  END IF;

  FOR sp IN SELECT * FROM jsonb_array_elements(COALESCE(_settlements, '[]'::jsonb)) LOOP
    IF COALESCE((sp->>'amount')::numeric, 0) > 0
       AND NULLIF(btrim(sp->>'reference_no'), '') IS NOT NULL THEN
      v_pay_refs := v_pay_refs || btrim(sp->>'reference_no');
      INSERT INTO public.ipd_bill_payments (
        bill_id, hospital_id, kind, amount, payment_mode, reference_no, notes,
        paid_at, received_by, received_by_name,
        allocation_category, source_module, source_ref_table, source_ref_id)
      VALUES (
        _bill_id, b.hospital_id, 'payment', (sp->>'amount')::numeric,
        COALESCE(NULLIF(btrim(sp->>'mode'), ''), 'Settled at source'),
        btrim(sp->>'reference_no'),
        COALESCE(NULLIF(btrim(sp->>'notes'), ''), 'Collected in source module'),
        COALESCE((sp->>'paid_at')::timestamptz, now()),
        auth.uid(), public.ipd_actor_name(),
        NULLIF(btrim(sp->>'category'), ''),
        NULLIF(btrim(sp->>'source_module'), ''),
        NULLIF(btrim(sp->>'source_ref_table'), ''),
        NULLIF(btrim(sp->>'source_ref_id'), ''))
      ON CONFLICT (bill_id, reference_no) DO UPDATE
        SET amount = CASE WHEN public.ipd_bill_payments.source_module IS NOT NULL
                          THEN EXCLUDED.amount ELSE public.ipd_bill_payments.amount END,
            payment_mode = CASE WHEN public.ipd_bill_payments.source_module IS NOT NULL
                          THEN EXCLUDED.payment_mode ELSE public.ipd_bill_payments.payment_mode END,
            allocation_category = COALESCE(public.ipd_bill_payments.allocation_category, EXCLUDED.allocation_category),
            source_module = COALESCE(public.ipd_bill_payments.source_module, EXCLUDED.source_module),
            source_ref_table = COALESCE(public.ipd_bill_payments.source_ref_table, EXCLUDED.source_ref_table),
            source_ref_id = COALESCE(public.ipd_bill_payments.source_ref_id, EXCLUDED.source_ref_id);
      v_settled := v_settled + 1;
    END IF;
  END LOOP;

  -- Money refunded or reversed at the source counter must leave the IPD ledger
  -- too, or the patient is credited money they no longer hold.
  IF _sources IS NOT NULL AND array_length(_sources, 1) > 0 THEN
    DELETE FROM public.ipd_bill_payments p
     WHERE p.bill_id = _bill_id
       AND p.source_module IS NOT NULL
       AND p.source_ref_table = ANY(_sources)
       AND p.reference_no IS NOT NULL
       AND p.reference_no <> ALL(v_pay_refs);
  END IF;

  UPDATE public.ipd_bills SET last_synced_at = now() WHERE id = _bill_id;

  IF v_added > 0 OR v_settled > 0 OR v_retired > 0 THEN
    PERFORM public.ipd_bill_log(
      _bill_id, b.hospital_id, 'CHARGES_SYNCED',
      jsonb_build_object('added', v_added, 'settlements', v_settled, 'retired', v_retired,
                         'sources', to_jsonb(COALESCE(_sources, ARRAY[]::text[]))));
  END IF;
  PERFORM public.ipd_bill_recalc(_bill_id);
  RETURN jsonb_build_object('success', true, 'added', v_added, 'settled', v_settled, 'retired', v_retired);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.ipd_bill_sync_charges(uuid, jsonb, jsonb, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_sync_charges(uuid, jsonb, jsonb, text[]) TO authenticated;

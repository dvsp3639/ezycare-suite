DROP FUNCTION IF EXISTS public.ipd_bill_sync_charges(uuid, jsonb);

CREATE OR REPLACE FUNCTION public.ipd_bill_sync_charges(_bill_id uuid, _items jsonb, _settlements jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.ipd_bills; it jsonb; sp jsonb; v_added int := 0; v_settled int := 0;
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
      COALESCE(it->>'category', 'Other Charges'),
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

  -- Amounts already collected in the source module (Pharmacy / Diagnostics / Day Care).
  FOR sp IN SELECT * FROM jsonb_array_elements(COALESCE(_settlements, '[]'::jsonb)) LOOP
    IF COALESCE((sp->>'amount')::numeric, 0) > 0
       AND NOT EXISTS (
         SELECT 1 FROM public.ipd_bill_payments
         WHERE bill_id = _bill_id AND reference_no = (sp->>'reference_no')
       ) THEN
      INSERT INTO public.ipd_bill_payments (bill_id, hospital_id, kind, amount, payment_mode, reference_no, notes, paid_at, received_by, received_by_name)
      VALUES (_bill_id, b.hospital_id, 'payment', (sp->>'amount')::numeric,
              COALESCE(sp->>'mode', 'Settled at source'), sp->>'reference_no',
              COALESCE(sp->>'notes', 'Collected in source module'),
              COALESCE((sp->>'paid_at')::timestamptz, now()), auth.uid(), public.ipd_actor_name());
      v_settled := v_settled + 1;
    END IF;
  END LOOP;

  IF v_added > 0 OR v_settled > 0 THEN
    PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'CHARGES_SYNCED',
      jsonb_build_object('added', v_added, 'settlements', v_settled));
  END IF;
  PERFORM public.ipd_bill_recalc(_bill_id);
  RETURN jsonb_build_object('success', true, 'added', v_added, 'settled', v_settled);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ipd_bill_sync_charges(uuid, jsonb, jsonb) FROM anon;
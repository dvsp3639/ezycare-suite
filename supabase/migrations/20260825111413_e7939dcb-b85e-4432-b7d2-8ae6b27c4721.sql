DO $$
DECLARE
  v_duplicates jsonb;
BEGIN
  SELECT jsonb_agg(to_jsonb(d))
    INTO v_duplicates
  FROM (
    SELECT bill_id, source_module, source_ref_table, source_ref_id, count(*) AS row_count
    FROM public.ipd_bill_items
    WHERE source_ref_id IS NOT NULL
    GROUP BY bill_id, source_module, source_ref_table, source_ref_id
    HAVING count(*) > 1
  ) d;

  IF v_duplicates IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate IPD billing source transactions require manual financial review before uniqueness can be enforced: %', v_duplicates;
  END IF;
END;
$$;

ALTER TABLE public.ipd_bill_items
  ADD COLUMN admission_id uuid,
  ADD COLUMN patient_id uuid;

UPDATE public.ipd_bill_items i
SET admission_id = b.admission_id,
    patient_id = a.patient_id
FROM public.ipd_bills b
JOIN public.ipd_admissions a ON a.id = b.admission_id
WHERE i.bill_id = b.id;

ALTER TABLE public.ipd_bill_items
  ALTER COLUMN admission_id SET NOT NULL;

ALTER TABLE public.ipd_bill_items
  ADD CONSTRAINT ipd_bill_items_admission_fk
    FOREIGN KEY (admission_id) REFERENCES public.ipd_admissions(id) ON DELETE CASCADE,
  ADD CONSTRAINT ipd_bill_items_patient_fk
    FOREIGN KEY (patient_id) REFERENCES public.patients(id) ON DELETE SET NULL;

DROP INDEX IF EXISTS public.ipd_bill_items_source_uniq;

CREATE UNIQUE INDEX ipd_bill_items_source_uniq
  ON public.ipd_bill_items (bill_id, source_module, source_ref_table, source_ref_id);

CREATE INDEX ipd_bill_items_admission_idx
  ON public.ipd_bill_items (admission_id);

DO $$
DECLARE
  v_duplicates jsonb;
BEGIN
  SELECT jsonb_agg(to_jsonb(d))
    INTO v_duplicates
  FROM (
    SELECT bill_id, reference_no, count(*) AS row_count
    FROM public.ipd_bill_payments
    WHERE reference_no IS NOT NULL
    GROUP BY bill_id, reference_no
    HAVING count(*) > 1
  ) d;

  IF v_duplicates IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate IPD billing source settlements require manual financial review before uniqueness can be enforced: %', v_duplicates;
  END IF;
END;
$$;

CREATE UNIQUE INDEX ipd_bill_payments_reference_uniq
  ON public.ipd_bill_payments (bill_id, reference_no);

CREATE OR REPLACE FUNCTION public.ipd_bill_sync_charges(_bill_id uuid, _items jsonb, _settlements jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b public.ipd_bills;
  v_patient_id uuid;
  it jsonb;
  sp jsonb;
  v_added int := 0;
  v_settled int := 0;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed');
  END IF;
  IF b.finalized_at IS NOT NULL OR b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', true, 'locked', true, 'added', 0, 'settled', 0);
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

  FOR sp IN SELECT * FROM jsonb_array_elements(COALESCE(_settlements, '[]'::jsonb)) LOOP
    IF COALESCE((sp->>'amount')::numeric, 0) > 0
       AND NULLIF(btrim(sp->>'reference_no'), '') IS NOT NULL THEN
      INSERT INTO public.ipd_bill_payments (
        bill_id, hospital_id, kind, amount, payment_mode, reference_no, notes,
        paid_at, received_by, received_by_name)
      VALUES (
        _bill_id, b.hospital_id, 'payment', (sp->>'amount')::numeric,
        COALESCE(NULLIF(btrim(sp->>'mode'), ''), 'Settled at source'),
        btrim(sp->>'reference_no'),
        COALESCE(NULLIF(btrim(sp->>'notes'), ''), 'Collected in source module'),
        COALESCE((sp->>'paid_at')::timestamptz, now()),
        auth.uid(), public.ipd_actor_name())
      ON CONFLICT (bill_id, reference_no) DO NOTHING;
      IF FOUND THEN v_settled := v_settled + 1; END IF;
    END IF;
  END LOOP;

  IF v_added > 0 OR v_settled > 0 THEN
    PERFORM public.ipd_bill_log(
      _bill_id, b.hospital_id, 'CHARGES_SYNCED',
      jsonb_build_object('added', v_added, 'settlements', v_settled));
  END IF;
  PERFORM public.ipd_bill_recalc(_bill_id);
  RETURN jsonb_build_object('success', true, 'added', v_added, 'settled', v_settled);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ipd_bill_sync_charges(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_sync_charges(uuid, jsonb, jsonb) TO authenticated, service_role;
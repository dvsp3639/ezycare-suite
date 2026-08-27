ALTER TABLE public.ipd_bill_payments
  ADD COLUMN IF NOT EXISTS allocation_category text,
  ADD COLUMN IF NOT EXISTS source_module text,
  ADD COLUMN IF NOT EXISTS source_ref_table text,
  ADD COLUMN IF NOT EXISTS source_ref_id text;

CREATE INDEX IF NOT EXISTS idx_ipd_bill_payments_alloc
  ON public.ipd_bill_payments (bill_id, allocation_category);

-- Backfill existing settlements imported from source counters.
UPDATE public.ipd_bill_payments p SET
  source_module = COALESCE(p.source_module, split_part(p.reference_no, ':', 1)),
  source_ref_table = COALESCE(p.source_ref_table, split_part(p.reference_no, ':', 1)),
  source_ref_id = COALESCE(p.source_ref_id, split_part(p.reference_no, ':', 2)),
  allocation_category = COALESCE(p.allocation_category, CASE split_part(p.reference_no, ':', 1)
    WHEN 'pharmacy_order' THEN 'Medicines'
    WHEN 'lab_order' THEN 'Diagnostics / Laboratory'
    WHEN 'appointment' THEN 'Doctor / Consultation Charges'
    WHEN 'daycare_bill' THEN 'Other Charges'
    ELSE NULL END)
WHERE p.reference_no LIKE '%:%'
  AND split_part(p.reference_no, ':', 1) IN ('pharmacy_order','lab_order','appointment','daycare_bill');

CREATE OR REPLACE FUNCTION public.ipd_bill_sync_charges(_bill_id uuid, _items jsonb, _settlements jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        SET allocation_category = COALESCE(public.ipd_bill_payments.allocation_category, EXCLUDED.allocation_category),
            source_module = COALESCE(public.ipd_bill_payments.source_module, EXCLUDED.source_module),
            source_ref_table = COALESCE(public.ipd_bill_payments.source_ref_table, EXCLUDED.source_ref_table),
            source_ref_id = COALESCE(public.ipd_bill_payments.source_ref_id, EXCLUDED.source_ref_id);
      v_settled := v_settled + 1;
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
$function$;

-- Read-only category-wise Total / Paid / Due straight from the ledger.
CREATE OR REPLACE FUNCTION public.ipd_bill_category_breakdown(_bill_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  b public.ipd_bills;
  v_rows jsonb;
  v_alloc_paid numeric := 0;
  v_unalloc numeric := 0;
  v_advance numeric := 0;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed');
  END IF;

  WITH charges AS (
    SELECT category, COALESCE(SUM(total), 0) AS total
    FROM public.ipd_bill_items
    WHERE bill_id = _bill_id AND cancelled_at IS NULL
    GROUP BY category
  ), paid AS (
    SELECT allocation_category AS category, COALESCE(SUM(amount), 0) AS paid
    FROM public.ipd_bill_payments
    WHERE bill_id = _bill_id AND allocation_category IS NOT NULL
    GROUP BY allocation_category
  ), merged AS (
    SELECT COALESCE(c.category, p.category) AS category,
           COALESCE(c.total, 0) AS total,
           COALESCE(p.paid, 0) AS paid
    FROM charges c FULL OUTER JOIN paid p ON p.category = c.category
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'category', category,
           'total', ROUND(total, 2),
           'paid', ROUND(paid, 2),
           'due', ROUND(GREATEST(total - paid, 0), 2)
         ) ORDER BY category), '[]'::jsonb)
    INTO v_rows FROM merged;

  SELECT COALESCE(SUM(amount) FILTER (WHERE allocation_category IS NOT NULL), 0),
         COALESCE(SUM(amount) FILTER (WHERE allocation_category IS NULL AND kind = 'payment'), 0),
         COALESCE(SUM(amount) FILTER (WHERE kind = 'advance'), 0)
    INTO v_alloc_paid, v_unalloc, v_advance
    FROM public.ipd_bill_payments WHERE bill_id = _bill_id;

  RETURN jsonb_build_object(
    'success', true,
    'bill_id', b.id,
    'bill_no', b.bill_no,
    'categories', v_rows,
    'allocated_paid', ROUND(v_alloc_paid, 2),
    'unallocated_paid', ROUND(v_unalloc, 2),
    'advance', ROUND(v_advance, 2),
    'gross', ROUND(COALESCE(b.gross_total, 0), 2),
    'discount', ROUND(COALESCE(b.discount_amount, 0), 2),
    'tax', ROUND(COALESCE(b.tax_amount, 0), 2),
    'net_payable', ROUND(COALESCE(b.net_total, 0), 2),
    'total_paid', ROUND(COALESCE(b.advance_total, 0) + COALESCE(b.paid_total, 0), 2),
    'balance_due', ROUND(COALESCE(b.balance_due, 0), 2),
    'refund_due', ROUND(COALESCE(b.refund_due, 0), 2),
    'status', b.status);
END;
$function$;

REVOKE ALL ON FUNCTION public.ipd_bill_category_breakdown(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_category_breakdown(uuid) TO authenticated;
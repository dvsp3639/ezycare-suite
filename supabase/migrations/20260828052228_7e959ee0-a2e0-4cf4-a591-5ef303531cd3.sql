
ALTER TABLE public.ipd_bills ADD COLUMN IF NOT EXISTS last_synced_at timestamptz;

-- ── 1. Reconciling charge sync (adds, updates collected money, retires cancelled sources) ──
DROP FUNCTION IF EXISTS public.ipd_bill_sync_charges(uuid, jsonb, jsonb);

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

  -- Retire imported charges whose source transaction no longer exists (cancelled
  -- lab order, cancelled pharmacy order, deleted surgical case…). Only modules
  -- that were actually refreshed in this run are considered, and manual /
  -- custom charges are never touched.
  IF _sources IS NOT NULL AND array_length(_sources, 1) > 0 THEN
    WITH retired AS (
      UPDATE public.ipd_bill_items i
         SET cancelled_at = now(),
             cancel_reason = 'Source transaction cancelled or removed in ' || i.source_module,
             cancelled_by_name = public.ipd_actor_name()
       WHERE i.bill_id = _bill_id
         AND i.cancelled_at IS NULL
         AND COALESCE(i.is_custom, false) = false
         AND i.source_ref_id IS NOT NULL
         AND i.source_module = ANY(_sources)
         AND (i.source_module || '|' || i.source_ref_table || '|' || i.source_ref_id) <> ALL(v_keys)
      RETURNING i.id, i.description, i.total
    )
    SELECT count(*) INTO v_retired FROM retired;
  END IF;

  -- Money collected at another counter: matched to its original transaction and
  -- kept in step with it, never inserted twice.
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

  -- A refund at the source counter (money given back) must disappear from the
  -- IPD ledger too, otherwise the patient is credited money they no longer hold.
  IF _sources IS NOT NULL AND array_length(_sources, 1) > 0 THEN
    DELETE FROM public.ipd_bill_payments p
     WHERE p.bill_id = _bill_id
       AND p.source_module IS NOT NULL
       AND p.source_module = ANY(_sources)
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

-- ── 2. Recalculation now nets refunds out of the money received ──
CREATE OR REPLACE FUNCTION public.ipd_bill_recalc(_bill_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  b public.ipd_bills;
  v_gross numeric := 0; v_disc numeric := 0; v_tax numeric := 0;
  v_net numeric := 0; v_adv numeric := 0; v_paid numeric := 0; v_refunded numeric := 0;
  v_bal numeric := 0; v_refund numeric := 0; v_status text;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;

  SELECT COALESCE(SUM(total), 0) INTO v_gross
    FROM public.ipd_bill_items WHERE bill_id = _bill_id AND cancelled_at IS NULL;

  IF b.discount_type = 'percent' THEN
    v_disc := ROUND(v_gross * LEAST(GREATEST(COALESCE(b.discount_value, 0), 0), 100) / 100.0, 2);
  ELSE
    v_disc := LEAST(GREATEST(COALESCE(b.discount_value, 0), 0), GREATEST(v_gross, 0));
  END IF;

  v_tax := ROUND(GREATEST(v_gross - v_disc, 0) * COALESCE(b.tax_rate, 0) / 100.0, 2);
  v_net := GREATEST(v_gross - v_disc, 0) + v_tax;

  SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'advance'), 0),
         COALESCE(SUM(amount) FILTER (WHERE kind = 'payment'), 0),
         COALESCE(SUM(amount) FILTER (WHERE kind = 'refund'), 0)
    INTO v_adv, v_paid, v_refunded
    FROM public.ipd_bill_payments WHERE bill_id = _bill_id;

  v_paid := v_paid - v_refunded;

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
    v_status := 'FINAL';
  ELSE
    v_status := 'DRAFT';
  END IF;

  UPDATE public.ipd_bills SET
    gross_total = v_gross, discount_amount = v_disc, tax_amount = v_tax,
    net_total = v_net, advance_total = v_adv, paid_total = v_paid,
    balance_due = v_bal, refund_due = v_refund, status = v_status
  WHERE id = _bill_id;

  RETURN jsonb_build_object('success', true, 'gross', v_gross, 'discount', v_disc, 'tax', v_tax,
    'net', v_net, 'advance', v_adv, 'paid', v_paid, 'refunded', v_refunded,
    'balance', v_bal, 'refund', v_refund, 'status', v_status);
END;
$function$;

-- ── 3. Split payments can name the category they settle and carry their own reference ──
CREATE OR REPLACE FUNCTION public.ipd_bill_add_payment(_bill_id uuid, _kind text, _splits jsonb, _allow_excess boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
      INSERT INTO public.ipd_bill_payments (bill_id, hospital_id, kind, amount, payment_mode,
        reference_no, notes, paid_at, received_by, received_by_name, allocation_category)
      VALUES (_bill_id, b.hospital_id, v_kind, (sp->>'amount')::numeric,
              COALESCE(sp->>'mode', 'Cash'), NULLIF(sp->>'reference_no', ''), NULLIF(sp->>'notes', ''),
              COALESCE((sp->>'paid_at')::timestamptz, now()), auth.uid(), public.ipd_actor_name(),
              NULLIF(btrim(sp->>'category'), ''));
    END IF;
  END LOOP;

  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id,
    CASE WHEN v_kind = 'advance' THEN 'ADVANCE_RECEIVED' ELSE 'PAYMENT_RECEIVED' END,
    jsonb_build_object('amount', v_sum, 'splits', _splits));
  RETURN public.ipd_bill_recalc(_bill_id);
END;
$function$;

-- ── 4. Recorded, reasoned refunds ──
CREATE OR REPLACE FUNCTION public.ipd_bill_add_refund(
  _bill_id uuid, _amount numeric, _mode text, _reason text, _reference_no text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE b public.ipd_bills; v_received numeric := 0;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is cancelled'); END IF;
  IF COALESCE(_amount, 0) <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Enter a refund amount'); END IF;
  IF NULLIF(btrim(COALESCE(_reason, '')), '') IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'A reason is required for a refund'); END IF;

  v_received := COALESCE(b.advance_total, 0) + COALESCE(b.paid_total, 0);
  IF _amount > v_received + 0.009 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Refund exceeds the money received on this bill');
  END IF;

  INSERT INTO public.ipd_bill_payments (bill_id, hospital_id, kind, amount, payment_mode,
    reference_no, notes, paid_at, received_by, received_by_name)
  VALUES (_bill_id, b.hospital_id, 'refund', _amount, COALESCE(NULLIF(btrim(_mode), ''), 'Cash'),
          NULLIF(btrim(_reference_no), ''), btrim(_reason), now(), auth.uid(), public.ipd_actor_name());

  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'REFUND_ISSUED',
    jsonb_build_object('amount', _amount, 'mode', _mode, 'reason', btrim(_reason),
                       'reference_no', NULLIF(btrim(_reference_no), '')));
  RETURN public.ipd_bill_recalc(_bill_id);
END;
$function$;

-- ── 5. Final bill only after charges and payments have been reconciled ──
CREATE OR REPLACE FUNCTION public.ipd_bill_finalize(_bill_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE b public.ipd_bills; v_disch timestamptz; v_post boolean := false;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is cancelled'); END IF;

  IF b.finalized_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'already_finalized', true,
      'bill_id', b.id, 'bill_no', b.bill_no, 'finalized_at', b.finalized_at);
  END IF;

  IF b.last_synced_at IS NULL OR b.last_synced_at < now() - interval '15 minutes' THEN
    RETURN jsonb_build_object('success', false, 'needs_sync', true,
      'error', 'Refresh charges to reconcile all modules before generating the final bill');
  END IF;

  SELECT discharge_date INTO v_disch FROM public.ipd_admissions WHERE id = b.admission_id;
  v_post := v_disch IS NOT NULL;

  UPDATE public.ipd_bills SET finalized_at = now(), finalized_by = auth.uid(),
    finalized_by_name = public.ipd_actor_name() WHERE id = _bill_id;

  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'BILL_FINALIZED',
    jsonb_build_object('net_total', b.net_total, 'post_discharge', v_post,
      'reconciled_at', b.last_synced_at,
      'note', CASE WHEN v_post THEN 'Final bill generated after discharge.' ELSE NULL END));

  PERFORM public.ipd_bill_recalc(_bill_id);
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  RETURN jsonb_build_object('success', true, 'already_finalized', false, 'bill_id', b.id,
    'bill_no', b.bill_no, 'finalized_at', b.finalized_at, 'post_discharge', v_post);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.ipd_bill_sync_charges(uuid, jsonb, jsonb, text[]) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ipd_bill_recalc(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ipd_bill_add_payment(uuid, text, jsonb, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ipd_bill_add_refund(uuid, numeric, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ipd_bill_finalize(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_sync_charges(uuid, jsonb, jsonb, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_recalc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_add_payment(uuid, text, jsonb, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_add_refund(uuid, numeric, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_finalize(uuid) TO authenticated;

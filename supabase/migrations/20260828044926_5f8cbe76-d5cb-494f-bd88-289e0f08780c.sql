-- 1. Bill status now includes FINAL
CREATE OR REPLACE FUNCTION public.ipd_bill_recalc(_bill_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    v_disc := LEAST(GREATEST(COALESCE(b.discount_value, 0), 0), GREATEST(v_gross, 0));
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
    'net', v_net, 'advance', v_adv, 'paid', v_paid, 'balance', v_bal, 'refund', v_refund, 'status', v_status);
END;
$function$;

-- 2. Idempotent finalisation + post-discharge note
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

  -- Idempotent: a finalised bill is simply returned, never duplicated.
  IF b.finalized_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'already_finalized', true,
      'bill_id', b.id, 'bill_no', b.bill_no, 'finalized_at', b.finalized_at);
  END IF;

  SELECT discharge_date INTO v_disch FROM public.ipd_admissions WHERE id = b.admission_id;
  v_post := v_disch IS NOT NULL;

  UPDATE public.ipd_bills SET finalized_at = now(), finalized_by = auth.uid(),
    finalized_by_name = public.ipd_actor_name() WHERE id = _bill_id;

  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'BILL_FINALIZED',
    jsonb_build_object('net_total', b.net_total, 'post_discharge', v_post,
      'note', CASE WHEN v_post THEN 'Final bill generated after discharge.' ELSE NULL END));

  PERFORM public.ipd_bill_recalc(_bill_id);
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  RETURN jsonb_build_object('success', true, 'already_finalized', false, 'bill_id', b.id,
    'bill_no', b.bill_no, 'finalized_at', b.finalized_at, 'post_discharge', v_post);
END;
$function$;

-- 3. Controlled post-finalisation adjustment (never edits or deletes history)
CREATE OR REPLACE FUNCTION public.ipd_bill_post_final_adjustment(
  _bill_id uuid, _category text, _description text, _amount numeric, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.ipd_bills; v_id uuid;
BEGIN
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;
  IF b.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed'); END IF;
  IF b.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is cancelled'); END IF;
  IF b.finalized_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is not finalised — edit it directly'); END IF;
  IF COALESCE(TRIM(_reason), '') = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'A reason is required'); END IF;
  IF COALESCE(_amount, 0) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Enter an adjustment amount'); END IF;

  INSERT INTO public.ipd_bill_items (bill_id, hospital_id, admission_id, category, description,
    source_module, quantity, unit_price, total, is_custom, note, created_by, created_by_name)
  VALUES (_bill_id, b.hospital_id, b.admission_id, COALESCE(NULLIF(_category, ''), 'Other Charges'),
    'ADJUSTMENT: ' || COALESCE(NULLIF(TRIM(_description), ''), 'Post-final adjustment'),
    'Billing Adjustment', 1, ROUND(_amount, 2), ROUND(_amount, 2), true,
    'Reason: ' || TRIM(_reason), auth.uid(), public.ipd_actor_name())
  RETURNING id INTO v_id;

  PERFORM public.ipd_bill_log(_bill_id, b.hospital_id, 'POST_FINAL_ADJUSTMENT',
    jsonb_build_object('item_id', v_id, 'bill_no', b.bill_no, 'amount', ROUND(_amount, 2),
      'description', _description, 'reason', TRIM(_reason)));

  PERFORM public.ipd_bill_recalc(_bill_id);
  RETURN jsonb_build_object('success', true, 'item_id', v_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.ipd_bill_post_final_adjustment(uuid, text, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_post_final_adjustment(uuid, text, text, numeric, text) TO authenticated;

-- Bring existing finalised, unpaid bills onto the new status vocabulary
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.ipd_bills WHERE status <> 'CANCELLED' LOOP
    PERFORM public.ipd_bill_recalc(r.id);
  END LOOP;
END $$;
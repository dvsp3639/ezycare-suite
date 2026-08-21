CREATE OR REPLACE FUNCTION public.daycare_collect_payment(_bill_id uuid, _payments jsonb, _client_txn_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  b public.daycare_bills%ROWTYPE;
  v_new numeric := 0;
  v_paid numeric;
  v_balance numeric;
  v_status text;
  v_name text;
  v_uid uuid := auth.uid();
  v_entries jsonb := '[]'::jsonb;
  p jsonb;
BEGIN
  SELECT * INTO b FROM public.daycare_bills WHERE id = _bill_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bill not found'; END IF;

  IF _client_txn_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(b.payments, '[]'::jsonb)) e
    WHERE e->>'txn_id' = _client_txn_id
  ) THEN
    RETURN jsonb_build_object('duplicate', true, 'amount_paid', b.amount_paid, 'payment_status', b.payment_status);
  END IF;

  SELECT full_name INTO v_name FROM public.profiles WHERE user_id = v_uid;

  FOR p IN SELECT * FROM jsonb_array_elements(COALESCE(_payments, '[]'::jsonb)) LOOP
    IF COALESCE((p->>'amount')::numeric, 0) > 0 THEN
      v_new := v_new + (p->>'amount')::numeric;
      v_entries := v_entries || jsonb_build_object(
        'mode', COALESCE(p->>'mode', 'Cash'),
        'amount', (p->>'amount')::numeric,
        'reference', COALESCE(p->>'reference', ''),
        'at', now(),
        'by', v_uid,
        'by_name', COALESCE(v_name, 'Staff'),
        'txn_id', _client_txn_id
      );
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
  SET payments = COALESCE(payments, '[]'::jsonb) || v_entries,
      amount_paid = v_paid,
      payment_status = v_status,
      payment_mode = (
        SELECT string_agg(DISTINCT x->>'mode', ' + ')
        FROM jsonb_array_elements(COALESCE(b.payments, '[]'::jsonb) || v_entries) x
      ),
      collected_by = COALESCE(collected_by, v_uid),
      collected_by_name = COALESCE(collected_by_name, v_name),
      collected_at = now()
  WHERE id = _bill_id;

  -- Once fully paid, lock the bill's lines so they can never be edited or re-billed.
  IF v_status = 'Paid' THEN
    UPDATE public.daycare_case_items
       SET bill_id = _bill_id
     WHERE session_id = b.session_id
       AND bill_id IS NULL
       AND item_type <> 'investigation';
  END IF;

  RETURN jsonb_build_object('amount_paid', v_paid, 'balance', GREATEST(v_balance, 0), 'payment_status', v_status, 'bill_id', _bill_id);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.daycare_collect_payment(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daycare_collect_payment(uuid, jsonb, text) TO authenticated, service_role;
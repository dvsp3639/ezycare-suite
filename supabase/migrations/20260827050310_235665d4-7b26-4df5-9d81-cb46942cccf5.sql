CREATE OR REPLACE FUNCTION public.complete_prescription_order(_order_id uuid, _pharmacy_order_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _hid uuid := get_user_hospital_id(auth.uid());
  _order public.prescription_orders%ROWTYPE;
  _who text := '';
BEGIN
  SELECT * INTO _order FROM public.prescription_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Prescription order not found'; END IF;
  IF _hid IS NOT NULL AND _order.hospital_id <> _hid THEN RAISE EXCEPTION 'Not allowed'; END IF;

  -- Idempotent: an order that is already finished or cancelled can never be dispensed again.
  IF _order.status IN ('Dispensed', 'Completed', 'Cancelled') THEN
    RETURN jsonb_build_object('order_id', _order.id, 'status', _order.status, 'changed', false);
  END IF;

  SELECT COALESCE(full_name, '') INTO _who FROM public.profiles WHERE id = auth.uid();

  UPDATE public.prescription_orders
     SET status = 'Dispensed',
         dispensed_at = COALESCE(dispensed_at, now()),
         completed_at = now(),
         dispensed_by = auth.uid(),
         dispensed_by_name = COALESCE(NULLIF(_who, ''), dispensed_by_name, ''),
         pharmacy_order_id = COALESCE(_pharmacy_order_id, pharmacy_order_id)
   WHERE id = _order_id;

  UPDATE public.prescription_order_items
     SET quantity_dispensed = quantity
   WHERE order_id = _order_id
     AND COALESCE(status, 'Pending') <> 'Cancelled';

  RETURN jsonb_build_object('order_id', _order.id, 'status', 'Dispensed', 'changed', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.prescription_order_counts(_sources text[] DEFAULT NULL)
 RETURNS TABLE(source text, status text, cnt bigint)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(o.source, 'OPD')::text,
         COALESCE(o.status, 'Pending')::text,
         count(*)::bigint
    FROM public.prescription_orders o
   WHERE o.hospital_id = get_user_hospital_id(auth.uid())
     AND (_sources IS NULL OR COALESCE(o.source, 'OPD') = ANY(_sources))
   GROUP BY 1, 2;
$function$;

REVOKE ALL ON FUNCTION public.prescription_order_counts(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prescription_order_counts(text[]) TO authenticated;
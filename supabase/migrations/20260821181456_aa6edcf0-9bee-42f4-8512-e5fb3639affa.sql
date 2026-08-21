ALTER TABLE public.prescription_order_items
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'Pending',
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid,
  ADD COLUMN IF NOT EXISTS cancelled_by_name text;

CREATE OR REPLACE FUNCTION public.cancel_prescription_order_item(_item_id uuid, _reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _hospital uuid := public.get_user_hospital_id(auth.uid());
  _order_id uuid;
  _name text;
  _remaining int;
  _order_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF coalesce(btrim(_reason), '') = '' THEN
    RAISE EXCEPTION 'Cancellation reason is required';
  END IF;

  SELECT full_name INTO _name FROM public.profiles WHERE id = auth.uid();

  UPDATE public.prescription_order_items i
     SET status = 'Cancelled',
         cancel_reason = btrim(_reason),
         cancelled_at = now(),
         cancelled_by = auth.uid(),
         cancelled_by_name = coalesce(_name, '')
   WHERE i.id = _item_id
     AND i.hospital_id = _hospital
     AND i.status <> 'Cancelled'
   RETURNING i.order_id INTO _order_id;

  IF _order_id IS NULL THEN
    SELECT order_id INTO _order_id FROM public.prescription_order_items WHERE id = _item_id AND hospital_id = _hospital;
    IF _order_id IS NULL THEN
      RAISE EXCEPTION 'Item not found';
    END IF;
  END IF;

  SELECT count(*) INTO _remaining
    FROM public.prescription_order_items
   WHERE order_id = _order_id AND status <> 'Cancelled';

  IF _remaining = 0 THEN
    UPDATE public.prescription_orders
       SET status = 'Cancelled'
     WHERE id = _order_id AND status NOT IN ('Completed');
  END IF;

  SELECT status INTO _order_status FROM public.prescription_orders WHERE id = _order_id;

  RETURN jsonb_build_object('order_id', _order_id, 'remaining_items', _remaining, 'order_status', _order_status);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_prescription_order_item(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cancel_prescription_order_item(uuid, text) TO authenticated;
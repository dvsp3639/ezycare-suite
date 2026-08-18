
-- 1. Classification on existing inventory items (non-destructive)
ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS item_class text NOT NULL DEFAULT 'Consumable';

UPDATE public.inventory_items
   SET item_class = CASE WHEN category = 'Medicine' THEN 'Medicine' ELSE 'Consumable' END;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_items_item_class_check') THEN
    ALTER TABLE public.inventory_items
      ADD CONSTRAINT inventory_items_item_class_check CHECK (item_class IN ('Medicine','Consumable'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_inventory_items_class ON public.inventory_items (hospital_id, item_class);

-- 2. Link Day Care consumable lines to the inventory item they consumed
ALTER TABLE public.daycare_case_items
  ADD COLUMN IF NOT EXISTS inventory_item_id uuid REFERENCES public.inventory_items(id);

-- 3. Atomic consumable issue using the existing inventory stock engine
CREATE OR REPLACE FUNCTION public.daycare_issue_consumable(
  _session_id uuid,
  _inventory_item_id uuid,
  _qty numeric,
  _unit_price numeric DEFAULT NULL,
  _name text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _hid uuid := public.get_user_hospital_id(auth.uid());
  _inv public.inventory_items%ROWTYPE;
  _price numeric;
  _item public.daycare_case_items%ROWTYPE;
BEGIN
  IF _hid IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;
  IF COALESCE(_qty, 0) <= 0 THEN RAISE EXCEPTION 'Quantity must be greater than zero'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.daycare_sessions WHERE id = _session_id AND hospital_id = _hid) THEN
    RAISE EXCEPTION 'Day Care case not found for this hospital';
  END IF;

  SELECT * INTO _inv FROM public.inventory_items
    WHERE id = _inventory_item_id AND hospital_id = _hid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Consumable not found in inventory'; END IF;
  IF _inv.item_class = 'Medicine' THEN
    RAISE EXCEPTION '% is a medicine — issue it through the pharmacy/medicine workflow', _inv.name;
  END IF;
  IF COALESCE(_inv.stock, 0) < _qty THEN
    RAISE EXCEPTION 'Only % unit(s) of % available in stock', COALESCE(_inv.stock,0), _inv.name;
  END IF;

  _price := COALESCE(_unit_price, _inv.selling_price, _inv.unit_price, 0);

  UPDATE public.inventory_items
     SET stock = stock - _qty::int, updated_at = now()
   WHERE id = _inv.id;

  INSERT INTO public.daycare_case_items (
    hospital_id, session_id, item_type, ref_id, inventory_item_id, name,
    qty, unit_price, total, status, issued_qty
  ) VALUES (
    _hid, _session_id, 'consumable', _inv.id, _inv.id, COALESCE(_name, _inv.name),
    _qty, _price, _qty * _price, 'Completed', _qty
  ) RETURNING * INTO _item;

  PERFORM public.recalc_daycare_bill(_session_id);
  RETURN jsonb_build_object('case_item_id', _item.id, 'stock_left', COALESCE(_inv.stock,0) - _qty);
END;
$$;

-- 4. Remove / return a consumable line, restoring usable stock
CREATE OR REPLACE FUNCTION public.daycare_return_consumable(
  _case_item_id uuid,
  _condition text DEFAULT 'usable'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _hid uuid := public.get_user_hospital_id(auth.uid());
  _item public.daycare_case_items%ROWTYPE;
BEGIN
  IF _hid IS NULL THEN RAISE EXCEPTION 'No hospital access for current user'; END IF;

  SELECT * INTO _item FROM public.daycare_case_items
    WHERE id = _case_item_id AND hospital_id = _hid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Case item not found'; END IF;
  IF _item.item_type <> 'consumable' THEN RAISE EXCEPTION 'Not a consumable line'; END IF;

  IF _item.inventory_item_id IS NOT NULL AND COALESCE(_condition,'usable') = 'usable' THEN
    UPDATE public.inventory_items
       SET stock = stock + COALESCE(_item.qty,0)::int, updated_at = now()
     WHERE id = _item.inventory_item_id AND hospital_id = _hid;
  END IF;

  DELETE FROM public.daycare_case_items WHERE id = _case_item_id;
  PERFORM public.recalc_daycare_bill(_item.session_id);
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.daycare_issue_consumable(uuid, uuid, numeric, numeric, text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.daycare_return_consumable(uuid, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.daycare_issue_consumable(uuid, uuid, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.daycare_return_consumable(uuid, text) TO authenticated;

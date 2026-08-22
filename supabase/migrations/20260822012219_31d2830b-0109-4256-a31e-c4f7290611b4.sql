CREATE TABLE public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null,
  source text not null check (source in ('medicine','inventory')),
  item_id uuid not null,
  item_name text not null,
  batch_no text not null default '',
  direction text not null default 'decrease' check (direction in ('increase','decrease')),
  quantity numeric not null check (quantity > 0),
  reason text not null,
  notes text not null default '',
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  stock_before numeric,
  stock_after numeric,
  requested_by uuid,
  requested_by_name text not null default '',
  reviewed_by uuid,
  reviewed_by_name text not null default '',
  reviewed_at timestamptz,
  review_notes text not null default '',
  created_at timestamptz not null default now()
);

GRANT SELECT, INSERT, UPDATE ON public.stock_adjustments TO authenticated;
GRANT ALL ON public.stock_adjustments TO service_role;
ALTER TABLE public.stock_adjustments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stock_adjustments_select" ON public.stock_adjustments FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(),'super_admin'));

CREATE INDEX idx_stock_adj_hospital_status ON public.stock_adjustments (hospital_id, status, created_at DESC);

CREATE OR REPLACE FUNCTION public.request_stock_adjustment(
  _source text, _item_id uuid, _batch_no text, _direction text,
  _quantity numeric, _reason text, _notes text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _hid uuid; _name text; _stock numeric; _uid uuid; _uname text; _row public.stock_adjustments;
BEGIN
  _uid := auth.uid();
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _quantity IS NULL OR _quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be greater than zero'; END IF;
  IF coalesce(btrim(_reason),'') = '' THEN RAISE EXCEPTION 'Reason is required'; END IF;
  IF _direction NOT IN ('increase','decrease') THEN RAISE EXCEPTION 'Invalid direction'; END IF;

  IF _source = 'medicine' THEN
    SELECT hospital_id, name, coalesce(stock,0) INTO _hid, _name, _stock FROM public.medicines WHERE id = _item_id;
  ELSIF _source = 'inventory' THEN
    SELECT hospital_id, name, coalesce(stock,0) INTO _hid, _name, _stock FROM public.inventory_items WHERE id = _item_id;
  ELSE
    RAISE EXCEPTION 'Invalid source';
  END IF;
  IF _hid IS NULL THEN RAISE EXCEPTION 'Item not found'; END IF;
  IF _direction = 'decrease' AND _quantity > _stock THEN
    RAISE EXCEPTION 'Adjustment quantity exceeds available stock (%)', _stock;
  END IF;

  SELECT full_name INTO _uname FROM public.profiles WHERE id = _uid;

  INSERT INTO public.stock_adjustments (
    hospital_id, source, item_id, item_name, batch_no, direction, quantity,
    reason, notes, requested_by, requested_by_name, stock_before
  ) VALUES (
    _hid, _source, _item_id, _name, coalesce(_batch_no,''), _direction, _quantity,
    _reason, coalesce(_notes,''), _uid, coalesce(_uname,''), _stock
  ) RETURNING * INTO _row;

  RETURN to_jsonb(_row);
END; $$;

CREATE OR REPLACE FUNCTION public.review_stock_adjustment(
  _adjustment_id uuid, _approve boolean, _notes text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid; _uname text; _adj public.stock_adjustments; _delta numeric; _new numeric; _cur numeric;
BEGIN
  _uid := auth.uid();
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT (public.has_role(_uid,'hospital_admin') OR public.has_role(_uid,'super_admin')) THEN
    RAISE EXCEPTION 'Only an administrator can approve or reject stock adjustments';
  END IF;

  SELECT * INTO _adj FROM public.stock_adjustments WHERE id = _adjustment_id FOR UPDATE;
  IF _adj.id IS NULL THEN RAISE EXCEPTION 'Adjustment not found'; END IF;
  IF _adj.status <> 'Pending' THEN RAISE EXCEPTION 'This adjustment is already %', _adj.status; END IF;

  SELECT full_name INTO _uname FROM public.profiles WHERE id = _uid;

  IF NOT _approve THEN
    UPDATE public.stock_adjustments
      SET status='Rejected', reviewed_by=_uid, reviewed_by_name=coalesce(_uname,''),
          reviewed_at=now(), review_notes=coalesce(_notes,'')
      WHERE id=_adj.id RETURNING * INTO _adj;
    RETURN to_jsonb(_adj);
  END IF;

  _delta := CASE WHEN _adj.direction = 'increase' THEN _adj.quantity ELSE -_adj.quantity END;

  IF _adj.source = 'medicine' THEN
    SELECT coalesce(stock,0) INTO _cur FROM public.medicines WHERE id=_adj.item_id FOR UPDATE;
  ELSE
    SELECT coalesce(stock,0) INTO _cur FROM public.inventory_items WHERE id=_adj.item_id FOR UPDATE;
  END IF;
  IF _cur IS NULL THEN RAISE EXCEPTION 'Item no longer exists'; END IF;

  _new := _cur + _delta;
  IF _new < 0 THEN RAISE EXCEPTION 'Insufficient stock: available %, requested %', _cur, _adj.quantity; END IF;

  IF _adj.source = 'medicine' THEN
    UPDATE public.medicines SET stock=_new, updated_at=now() WHERE id=_adj.item_id;
  ELSE
    UPDATE public.inventory_items SET stock=_new, updated_at=now() WHERE id=_adj.item_id;
  END IF;

  UPDATE public.stock_adjustments
    SET status='Approved', reviewed_by=_uid, reviewed_by_name=coalesce(_uname,''),
        reviewed_at=now(), review_notes=coalesce(_notes,''),
        stock_before=_cur, stock_after=_new
    WHERE id=_adj.id RETURNING * INTO _adj;

  RETURN to_jsonb(_adj);
END; $$;

REVOKE ALL ON FUNCTION public.request_stock_adjustment(text,uuid,text,text,numeric,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_stock_adjustment(uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_stock_adjustment(text,uuid,text,text,numeric,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_stock_adjustment(uuid,boolean,text) TO authenticated;
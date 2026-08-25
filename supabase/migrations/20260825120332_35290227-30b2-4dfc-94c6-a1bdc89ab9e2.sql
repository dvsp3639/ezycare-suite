-- 1. Allow PER_HOUR billing unit
ALTER TABLE public.billing_master DROP CONSTRAINT IF EXISTS billing_master_billing_unit_check;
ALTER TABLE public.billing_master ADD CONSTRAINT billing_master_billing_unit_check
  CHECK (billing_unit = ANY (ARRAY['ONE_TIME','PER_ITEM','PER_DAY','PER_HOUR','PER_VISIT','PER_SERVICE','PER_SESSION','PER_TEST','PER_PROCEDURE','PER_PACKAGE','MANUAL']));

-- 2. Snapshot link from bill lines back to the master service
ALTER TABLE public.ipd_bill_items
  ADD COLUMN IF NOT EXISTS billing_master_id uuid REFERENCES public.billing_master(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS item_code text;

CREATE INDEX IF NOT EXISTS ipd_bill_items_master_idx ON public.ipd_bill_items (billing_master_id);

-- 3. Usage statistics for recently / frequently used suggestions
CREATE OR REPLACE FUNCTION public.billing_master_usage()
RETURNS TABLE (master_id uuid, use_count bigint, last_used_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.billing_master_id, count(*)::bigint, max(COALESCE(i.occurred_at, i.created_at))
  FROM public.ipd_bill_items i
  WHERE i.billing_master_id IS NOT NULL
    AND i.cancelled_at IS NULL
    AND i.hospital_id = public.get_user_hospital_id(auth.uid())
  GROUP BY i.billing_master_id
$$;

REVOKE ALL ON FUNCTION public.billing_master_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_master_usage() TO authenticated;

-- 4. Only in-force tariffs can be charged; store master link + code snapshot
CREATE OR REPLACE FUNCTION public.ipd_bill_add_service_item(
  _bill_id uuid, _master_id uuid, _quantity numeric DEFAULT 1,
  _service_date timestamptz DEFAULT NULL, _note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _bill public.ipd_bills%ROWTYPE;
  _m public.billing_master%ROWTYPE;
  _qty numeric := GREATEST(COALESCE(_quantity, 1), 0.0001);
  _item_id uuid;
  _on date := COALESCE(_service_date::date, CURRENT_DATE);
BEGIN
  SELECT * INTO _bill FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill not found');
  END IF;
  IF _bill.hospital_id <> public.get_user_hospital_id(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed');
  END IF;
  IF _bill.status IN ('PAID', 'CANCELLED') OR _bill.finalized_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bill is finalized and cannot be modified');
  END IF;

  SELECT * INTO _m FROM public.billing_master WHERE id = _master_id AND hospital_id = _bill.hospital_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Billing master service not found');
  END IF;
  IF NOT _m.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'Service is inactive and cannot be billed');
  END IF;
  IF (_m.effective_from IS NOT NULL AND _m.effective_from > _on)
     OR (_m.effective_to IS NOT NULL AND _m.effective_to < _on) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Service tariff is not effective on this date');
  END IF;

  _item_id := gen_random_uuid();

  INSERT INTO public.ipd_bill_items (
    id, bill_id, hospital_id, admission_id, category, description,
    source_module, source_ref_table, source_ref_id, billing_master_id, item_code,
    quantity, unit_price, discount, tax_rate, tax_amount, total,
    is_custom, note, occurred_at, created_by, created_by_name
  ) VALUES (
    _item_id, _bill_id, _bill.hospital_id, _bill.admission_id, _m.category, _m.name,
    'BILLING', 'billing_master', _master_id::text || ':' || _item_id::text, _m.id, _m.code,
    _qty, _m.default_rate, 0, _m.tax_rate,
    ROUND(_qty * _m.default_rate * COALESCE(_m.tax_rate, 0) / 100.0, 2),
    ROUND(_qty * _m.default_rate, 2),
    false, _note, COALESCE(_service_date, now()), auth.uid(),
    (SELECT full_name FROM public.profiles WHERE id = auth.uid())
  );

  PERFORM public.ipd_bill_recalc(_bill_id);
  PERFORM public.ipd_bill_log(_bill_id, 'service_added',
    jsonb_build_object('service', _m.name, 'code', _m.code, 'quantity', _qty, 'rate', _m.default_rate));

  RETURN jsonb_build_object('success', true, 'item_id', _item_id);
END;
$$;

REVOKE ALL ON FUNCTION public.ipd_bill_add_service_item(uuid, uuid, numeric, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_add_service_item(uuid, uuid, numeric, timestamptz, text) TO authenticated;

-- 5. Audit non-rate master changes too
CREATE OR REPLACE FUNCTION public.billing_master_log_rate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _name text;
  _changes text[] := ARRAY[]::text[];
  _rate_changed boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    _rate_changed := (NEW.default_rate IS DISTINCT FROM OLD.default_rate)
                  OR (NEW.tax_rate IS DISTINCT FROM OLD.tax_rate);
    IF NEW.name IS DISTINCT FROM OLD.name THEN
      _changes := _changes || format('name %s → %s', OLD.name, NEW.name);
    END IF;
    IF NEW.category IS DISTINCT FROM OLD.category THEN
      _changes := _changes || format('category %s → %s', OLD.category, NEW.category);
    END IF;
    IF NEW.billing_unit IS DISTINCT FROM OLD.billing_unit THEN
      _changes := _changes || format('billing unit %s → %s', OLD.billing_unit, NEW.billing_unit);
    END IF;
    IF NEW.item_type IS DISTINCT FROM OLD.item_type THEN
      _changes := _changes || format('type %s → %s', OLD.item_type, NEW.item_type);
    END IF;
    IF NEW.code IS DISTINCT FROM OLD.code THEN
      _changes := _changes || format('code %s → %s', COALESCE(OLD.code,'—'), COALESCE(NEW.code,'—'));
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      _changes := _changes || CASE WHEN NEW.is_active THEN 'activated' ELSE 'deactivated' END;
    END IF;
    IF NEW.effective_from IS DISTINCT FROM OLD.effective_from
       OR NEW.effective_to IS DISTINCT FROM OLD.effective_to THEN
      _changes := _changes || 'effective dates changed';
    END IF;

    IF NOT _rate_changed AND array_length(_changes, 1) IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT COALESCE(p.full_name, '') INTO _name FROM public.profiles p WHERE p.id = auth.uid();

  INSERT INTO public.billing_master_rate_history
    (hospital_id, master_id, old_rate, new_rate, old_tax_rate, new_tax_rate, effective_from, reason, changed_by, changed_by_name)
  VALUES (
    NEW.hospital_id, NEW.id,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.default_rate END,
    NEW.default_rate,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.tax_rate END,
    NEW.tax_rate,
    NEW.effective_from,
    NULLIF(array_to_string(_changes, ', '), ''),
    auth.uid(), NULLIF(_name, '')
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_master_log_rate() FROM PUBLIC, anon, authenticated;
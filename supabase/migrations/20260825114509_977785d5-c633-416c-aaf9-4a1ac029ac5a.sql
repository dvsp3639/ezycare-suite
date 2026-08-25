
CREATE TABLE public.billing_master (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  name text NOT NULL,
  code text,
  category text NOT NULL DEFAULT 'Other Charges',
  item_type text NOT NULL DEFAULT 'SERVICE'
    CHECK (item_type IN ('INVENTORY_ITEM','SERVICE','IPD_SERVICE','DIAGNOSTIC','PROCEDURE','PACKAGE','OTHER')),
  billing_unit text NOT NULL DEFAULT 'PER_SERVICE'
    CHECK (billing_unit IN ('ONE_TIME','PER_ITEM','PER_DAY','PER_VISIT','PER_SERVICE','PER_SESSION','PER_TEST','PER_PROCEDURE','PER_PACKAGE','MANUAL')),
  default_rate numeric NOT NULL DEFAULT 0,
  tax_rate numeric NOT NULL DEFAULT 0,
  tax_inclusive boolean NOT NULL DEFAULT false,
  auto_daily boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to date,
  source_module text NOT NULL DEFAULT 'BILLING',
  inventory_item_id uuid,
  description text,
  created_by uuid,
  created_by_name text,
  updated_by uuid,
  updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uniq_billing_master_code ON public.billing_master (hospital_id, lower(code)) WHERE code IS NOT NULL AND code <> '';
CREATE INDEX idx_billing_master_hospital ON public.billing_master (hospital_id, is_active, item_type);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_master TO authenticated;
GRANT ALL ON public.billing_master TO service_role;
ALTER TABLE public.billing_master ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Hospital staff manage their billing master"
ON public.billing_master FOR ALL TO authenticated
USING (hospital_id = public.get_user_hospital_id(auth.uid()))
WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));

CREATE TABLE public.billing_master_rate_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  master_id uuid NOT NULL REFERENCES public.billing_master(id) ON DELETE CASCADE,
  old_rate numeric,
  new_rate numeric NOT NULL,
  old_tax_rate numeric,
  new_tax_rate numeric,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  reason text,
  changed_by uuid,
  changed_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_bm_rate_history_master ON public.billing_master_rate_history (master_id, created_at DESC);

GRANT SELECT, INSERT ON public.billing_master_rate_history TO authenticated;
GRANT ALL ON public.billing_master_rate_history TO service_role;
ALTER TABLE public.billing_master_rate_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Hospital staff read their rate history"
ON public.billing_master_rate_history FOR SELECT TO authenticated
USING (hospital_id = public.get_user_hospital_id(auth.uid()));

CREATE POLICY "Hospital staff append rate history"
ON public.billing_master_rate_history FOR INSERT TO authenticated
WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));

CREATE OR REPLACE FUNCTION public.billing_master_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _name text;
BEGIN
  SELECT COALESCE(p.full_name, '') INTO _name FROM public.profiles p WHERE p.id = auth.uid();

  IF TG_OP = 'INSERT' THEN
    IF NEW.hospital_id IS NULL THEN
      NEW.hospital_id := public.get_user_hospital_id(auth.uid());
    END IF;
    NEW.created_by := COALESCE(NEW.created_by, auth.uid());
    NEW.created_by_name := COALESCE(NEW.created_by_name, NULLIF(_name, ''));
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  NEW.hospital_id := OLD.hospital_id;
  NEW.created_by := OLD.created_by;
  NEW.created_by_name := OLD.created_by_name;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  NEW.updated_by_name := NULLIF(_name, '');
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_billing_master_before_write
BEFORE INSERT OR UPDATE ON public.billing_master
FOR EACH ROW EXECUTE FUNCTION public.billing_master_before_write();

CREATE OR REPLACE FUNCTION public.billing_master_log_rate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _name text;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.default_rate IS NOT DISTINCT FROM OLD.default_rate
     AND NEW.tax_rate IS NOT DISTINCT FROM OLD.tax_rate THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(p.full_name, '') INTO _name FROM public.profiles p WHERE p.id = auth.uid();

  INSERT INTO public.billing_master_rate_history
    (hospital_id, master_id, old_rate, new_rate, old_tax_rate, new_tax_rate, effective_from, changed_by, changed_by_name)
  VALUES (
    NEW.hospital_id, NEW.id,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.default_rate END,
    NEW.default_rate,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.tax_rate END,
    NEW.tax_rate,
    NEW.effective_from,
    auth.uid(), NULLIF(_name, '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_billing_master_log_rate
AFTER INSERT OR UPDATE ON public.billing_master
FOR EACH ROW EXECUTE FUNCTION public.billing_master_log_rate();

CREATE OR REPLACE FUNCTION public.ipd_bill_add_service_item(
  _bill_id uuid,
  _master_id uuid,
  _quantity numeric,
  _service_date timestamptz DEFAULT now(),
  _note text DEFAULT NULL
)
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

  _item_id := gen_random_uuid();

  INSERT INTO public.ipd_bill_items (
    id, bill_id, hospital_id, admission_id, category, description,
    source_module, source_ref_table, source_ref_id,
    quantity, unit_price, discount, tax_rate, tax_amount, total,
    is_custom, note, occurred_at, created_by, created_by_name
  ) VALUES (
    _item_id, _bill_id, _bill.hospital_id, _bill.admission_id, _m.category, _m.name,
    'BILLING', 'billing_master', _master_id::text || ':' || _item_id::text,
    _qty, _m.default_rate, 0, _m.tax_rate,
    ROUND(_qty * _m.default_rate * COALESCE(_m.tax_rate, 0) / 100.0, 2),
    ROUND(_qty * _m.default_rate, 2),
    false, _note, COALESCE(_service_date, now()), auth.uid(),
    (SELECT full_name FROM public.profiles WHERE id = auth.uid())
  );

  PERFORM public.ipd_bill_recalc(_bill_id);
  PERFORM public.ipd_bill_log(_bill_id, 'service_added',
    jsonb_build_object('service', _m.name, 'quantity', _qty, 'rate', _m.default_rate));

  RETURN jsonb_build_object('success', true, 'item_id', _item_id);
END;
$$;

REVOKE ALL ON FUNCTION public.ipd_bill_add_service_item(uuid, uuid, numeric, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_add_service_item(uuid, uuid, numeric, timestamptz, text) TO authenticated;

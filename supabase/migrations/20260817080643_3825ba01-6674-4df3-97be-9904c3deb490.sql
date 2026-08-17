-- Sample / Report identifier tracking for lab orders
CREATE TABLE IF NOT EXISTS public.lab_id_counters (
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  kind text NOT NULL,
  year int NOT NULL,
  counter int NOT NULL DEFAULT 0,
  PRIMARY KEY (hospital_id, kind, year)
);

GRANT SELECT ON public.lab_id_counters TO authenticated;
GRANT ALL ON public.lab_id_counters TO service_role;
ALTER TABLE public.lab_id_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Hospital users can view their lab counters"
  ON public.lab_id_counters FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

ALTER TABLE public.lab_orders
  ADD COLUMN IF NOT EXISTS sample_id text,
  ADD COLUMN IF NOT EXISTS sample_type text NOT NULL DEFAULT 'Blood',
  ADD COLUMN IF NOT EXISTS report_id text,
  ADD COLUMN IF NOT EXISTS collected_by text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS lab_orders_sample_id_key ON public.lab_orders (hospital_id, sample_id) WHERE sample_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS lab_orders_report_id_key ON public.lab_orders (hospital_id, report_id) WHERE report_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.next_lab_id(_hospital_id uuid, _kind text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _c int;
  _y int := EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Kolkata'))::int;
BEGIN
  INSERT INTO public.lab_id_counters (hospital_id, kind, year, counter)
  VALUES (_hospital_id, _kind, _y, 1)
  ON CONFLICT (hospital_id, kind, year)
  DO UPDATE SET counter = lab_id_counters.counter + 1
  RETURNING counter INTO _c;

  RETURN public.hospital_reg_prefix(_hospital_id) || '-' || upper(_kind) || '-' || _y::text || '-' || LPAD(_c::text, 5, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_lab_id(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_lab_id(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.assign_lab_order_ids()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.hospital_id IS NULL THEN
    NEW.hospital_id := public.get_user_hospital_id(auth.uid());
  END IF;

  IF NEW.sample_type IS NULL OR NEW.sample_type = '' THEN
    NEW.sample_type := CASE lower(COALESCE(NEW.category, ''))
      WHEN 'urine' THEN 'Urine'
      WHEN 'radiology' THEN 'Imaging'
      WHEN 'serology' THEN 'Serum'
      ELSE 'Blood'
    END;
  END IF;

  IF NEW.sample_id IS NULL OR NEW.sample_id = '' THEN
    NEW.sample_id := public.next_lab_id(NEW.hospital_id, 'smp');
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'Sample Collected' AND NEW.sample_collected_at IS NULL THEN
      NEW.sample_collected_at := now();
    END IF;
    IF NEW.status = 'Completed' AND (NEW.report_id IS NULL OR NEW.report_id = '') THEN
      NEW.report_id := public.next_lab_id(NEW.hospital_id, 'rpt');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_lab_order_ids_ins ON public.lab_orders;
CREATE TRIGGER trg_assign_lab_order_ids_ins
  BEFORE INSERT ON public.lab_orders
  FOR EACH ROW EXECUTE FUNCTION public.assign_lab_order_ids();

DROP TRIGGER IF EXISTS trg_assign_lab_order_ids_upd ON public.lab_orders;
CREATE TRIGGER trg_assign_lab_order_ids_upd
  BEFORE UPDATE ON public.lab_orders
  FOR EACH ROW EXECUTE FUNCTION public.assign_lab_order_ids();

-- Backfill existing rows
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT id, hospital_id, category, status FROM public.lab_orders WHERE sample_id IS NULL ORDER BY ordered_at LOOP
    UPDATE public.lab_orders
      SET sample_id = public.next_lab_id(r.hospital_id, 'smp'),
          sample_type = CASE lower(COALESCE(r.category,''))
            WHEN 'urine' THEN 'Urine' WHEN 'radiology' THEN 'Imaging'
            WHEN 'serology' THEN 'Serum' ELSE 'Blood' END,
          report_id = CASE WHEN r.status = 'Completed' THEN public.next_lab_id(r.hospital_id, 'rpt') ELSE NULL END
      WHERE id = r.id;
  END LOOP;
END $$;
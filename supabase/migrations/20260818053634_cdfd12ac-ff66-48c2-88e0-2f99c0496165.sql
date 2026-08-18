ALTER TABLE public.daycare_treatments
  ADD COLUMN IF NOT EXISTS icon text DEFAULT 'syringe',
  ADD COLUMN IF NOT EXISTS gst_percent numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS billing_price numeric(10,2),
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.daycare_treatment_consumables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  treatment_id uuid NOT NULL REFERENCES public.daycare_treatments(id) ON DELETE CASCADE,
  inventory_item_id uuid REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  item_name text NOT NULL,
  qty numeric(10,2) NOT NULL DEFAULT 1,
  unit_price numeric(10,2) NOT NULL DEFAULT 0,
  charge_separately boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.daycare_treatment_consumables TO authenticated;
GRANT ALL ON public.daycare_treatment_consumables TO service_role;

ALTER TABLE public.daycare_treatment_consumables ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS set_hospital_id_daycare_treatment_consumables ON public.daycare_treatment_consumables;
CREATE TRIGGER set_hospital_id_daycare_treatment_consumables
  BEFORE INSERT ON public.daycare_treatment_consumables
  FOR EACH ROW EXECUTE FUNCTION public.auto_set_hospital_id();

CREATE POLICY "hospital_access_daycare_treatment_consumables"
  ON public.daycare_treatment_consumables FOR ALL TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()))
  WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));

CREATE POLICY "super_admin_daycare_treatment_consumables"
  ON public.daycare_treatment_consumables FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE INDEX IF NOT EXISTS idx_dtc_treatment ON public.daycare_treatment_consumables(treatment_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_daycare_treatment_name ON public.daycare_treatments(hospital_id, lower(name));
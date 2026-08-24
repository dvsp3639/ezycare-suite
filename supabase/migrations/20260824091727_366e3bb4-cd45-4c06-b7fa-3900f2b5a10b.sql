ALTER TABLE public.lab_orders
  ADD COLUMN IF NOT EXISTS ipd_admission_id uuid REFERENCES public.ipd_admissions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ward_bed text;

CREATE INDEX IF NOT EXISTS idx_lab_orders_ipd_admission ON public.lab_orders(ipd_admission_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lab_orders_ipd_active_test
  ON public.lab_orders(ipd_admission_id, lower(test_name))
  WHERE ipd_admission_id IS NOT NULL AND status <> 'Cancelled';
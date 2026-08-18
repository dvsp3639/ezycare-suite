ALTER TABLE public.lab_orders
  ADD COLUMN IF NOT EXISTS daycare_session_id uuid REFERENCES public.daycare_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS order_source text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_lab_orders_daycare_session ON public.lab_orders(daycare_session_id);

CREATE UNIQUE INDEX IF NOT EXISTS lab_orders_unique_daycare_test
  ON public.lab_orders (daycare_session_id, lower(test_name))
  WHERE daycare_session_id IS NOT NULL AND status <> 'Cancelled';

ALTER TABLE public.daycare_case_items
  ADD COLUMN IF NOT EXISTS lab_order_id uuid REFERENCES public.lab_orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_daycare_case_items_lab_order ON public.daycare_case_items(lab_order_id);
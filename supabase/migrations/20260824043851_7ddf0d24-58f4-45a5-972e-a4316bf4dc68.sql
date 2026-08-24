ALTER TABLE public.lab_test_catalog
  ADD COLUMN IF NOT EXISTS test_type text NOT NULL DEFAULT 'single',
  ADD COLUMN IF NOT EXISTS sample_type text,
  ADD COLUMN IF NOT EXISTS tat_hours integer,
  ADD COLUMN IF NOT EXISTS description text;

ALTER TABLE public.lab_test_master
  ADD COLUMN IF NOT EXISTS test_type text NOT NULL DEFAULT 'single',
  ADD COLUMN IF NOT EXISTS sample_type text,
  ADD COLUMN IF NOT EXISTS tat_hours integer,
  ADD COLUMN IF NOT EXISTS description text;

ALTER TABLE public.lab_test_parameters
  ADD COLUMN IF NOT EXISTS result_type text NOT NULL DEFAULT 'numeric',
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0;

ALTER TABLE public.lab_orders
  ADD COLUMN IF NOT EXISTS test_type text NOT NULL DEFAULT 'single',
  ADD COLUMN IF NOT EXISTS parameter_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_lab_test_parameters_test_order
  ON public.lab_test_parameters (test_id, display_order);

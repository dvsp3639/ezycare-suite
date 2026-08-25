DROP INDEX IF EXISTS public.uniq_lab_order_admission_test;
DROP INDEX IF EXISTS public.idx_lab_orders_admission_test_unique;
DO $$
DECLARE idx text;
BEGIN
  FOR idx IN
    SELECT indexname FROM pg_indexes
    WHERE schemaname='public' AND tablename='lab_orders'
      AND indexdef ILIKE '%UNIQUE%' AND indexdef ILIKE '%ipd_admission_id%' AND indexdef ILIKE '%lower(test_name)%'
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS public.%I', idx);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_lab_order_admission_test_pending
  ON public.lab_orders(ipd_admission_id, lower(test_name))
  WHERE ipd_admission_id IS NOT NULL AND status IN ('Ordered','Sample Collected','In Progress');
WITH d AS (
  SELECT id, row_number() OVER (PARTITION BY appointment_id, lower(test_name) ORDER BY created_at, id) AS rn
  FROM public.lab_orders
  WHERE appointment_id IS NOT NULL AND status <> 'Completed'
), dupes AS (
  SELECT id FROM d WHERE rn > 1
)
DELETE FROM public.lab_results WHERE lab_order_id IN (SELECT id FROM dupes);

WITH d AS (
  SELECT id, row_number() OVER (PARTITION BY appointment_id, lower(test_name) ORDER BY created_at, id) AS rn
  FROM public.lab_orders
  WHERE appointment_id IS NOT NULL AND status <> 'Completed'
)
DELETE FROM public.lab_orders WHERE id IN (SELECT id FROM d WHERE rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS lab_orders_unique_appointment_test
  ON public.lab_orders (appointment_id, lower(test_name))
  WHERE appointment_id IS NOT NULL AND status <> 'Completed';
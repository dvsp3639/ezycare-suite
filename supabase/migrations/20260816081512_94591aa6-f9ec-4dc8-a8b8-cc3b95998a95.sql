ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS patient_age integer;
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS patient_gender text;
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS patient_mobile text;
ALTER TABLE public.lab_orders ADD COLUMN IF NOT EXISTS patient_address text;

UPDATE public.lab_orders lo
SET
  patient_age = p.age,
  patient_gender = p.gender,
  patient_mobile = p.mobile,
  patient_address = p.address
FROM public.patients p
WHERE p.registration_number = lo.patient_reg_no;

GRANT SELECT, INSERT, UPDATE ON public.lab_orders TO authenticated;
GRANT ALL ON public.lab_orders TO service_role;
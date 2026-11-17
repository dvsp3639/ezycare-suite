
-- 2. Diagnostic entry charges come from the hospital lab catalog unless set by a hospital admin / super admin.
CREATE OR REPLACE FUNCTION public.diagnostic_entries_enforce_cost()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _price numeric;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_role(auth.uid(), 'super_admin') OR EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid()
      AND ur.hospital_id = NEW.hospital_id AND ur.role = 'hospital_admin') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.cost IS NOT DISTINCT FROM OLD.cost AND NEW.test_name IS NOT DISTINCT FROM OLD.test_name THEN
    RETURN NEW;
  END IF;
  SELECT price INTO _price FROM public.lab_test_catalog
   WHERE hospital_id = NEW.hospital_id AND lower(btrim(name)) = lower(btrim(NEW.test_name))
   ORDER BY created_at LIMIT 1;
  IF _price IS NULL THEN
    RAISE EXCEPTION 'Test "%" is not in this hospital''s lab catalog; only a hospital administrator can set a custom charge', NEW.test_name;
  END IF;
  NEW.cost := _price;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.diagnostic_entries_enforce_cost() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS diagnostic_entries_enforce_cost ON public.diagnostic_entries;
CREATE TRIGGER diagnostic_entries_enforce_cost BEFORE INSERT OR UPDATE ON public.diagnostic_entries
FOR EACH ROW EXECUTE FUNCTION public.diagnostic_entries_enforce_cost();

-- 3. Appointments may only reference patients from the same hospital (covers all booking functions).
CREATE OR REPLACE FUNCTION public.appointments_validate_patient_hospital()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.patient_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.patient_id IS DISTINCT FROM OLD.patient_id OR NEW.hospital_id IS DISTINCT FROM OLD.hospital_id)
     AND NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.hospital_id = NEW.hospital_id) THEN
    RAISE EXCEPTION 'Patient does not belong to this hospital';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.appointments_validate_patient_hospital() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS appointments_validate_patient_hospital ON public.appointments;
CREATE TRIGGER appointments_validate_patient_hospital BEFORE INSERT OR UPDATE ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.appointments_validate_patient_hospital();

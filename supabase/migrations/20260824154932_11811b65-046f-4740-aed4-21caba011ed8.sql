ALTER TABLE public.ipd_admissions ADD COLUMN IF NOT EXISTS blood_group text;

CREATE OR REPLACE FUNCTION public.sync_admission_patient_details()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE p public.patients%ROWTYPE;
BEGIN
  IF NEW.patient_id IS NOT NULL THEN
    SELECT * INTO p FROM public.patients WHERE id = NEW.patient_id;
  END IF;
  IF p.id IS NULL AND NEW.registration_number IS NOT NULL THEN
    SELECT * INTO p FROM public.patients
     WHERE registration_number = NEW.registration_number
       AND hospital_id = NEW.hospital_id
     LIMIT 1;
  END IF;
  IF p.id IS NULL THEN RETURN NEW; END IF;

  NEW.patient_id := p.id;
  NEW.registration_number := COALESCE(NULLIF(NEW.registration_number,''), p.registration_number);
  NEW.patient_name := COALESCE(NULLIF(p.name,''), NEW.patient_name);
  NEW.age := COALESCE(NULLIF(p.age, 0), NULLIF(NEW.age, 0));
  NEW.gender := COALESCE(NULLIF(p.gender,''), NEW.gender);
  NEW.contact_number := COALESCE(NULLIF(p.mobile,''), NEW.contact_number);
  NEW.blood_group := COALESCE(NULLIF(p.blood_group,''), NEW.blood_group);
  NEW.emergency_contact := COALESCE(NULLIF(p.emergency_contact,''), NEW.emergency_contact);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_admission_patient_details() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_sync_admission_patient_details ON public.ipd_admissions;
CREATE TRIGGER trg_sync_admission_patient_details
BEFORE INSERT OR UPDATE ON public.ipd_admissions
FOR EACH ROW EXECUTE FUNCTION public.sync_admission_patient_details();

CREATE OR REPLACE FUNCTION public.sync_lab_order_patient_details()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE p public.patients%ROWTYPE; a public.ipd_admissions%ROWTYPE;
BEGIN
  IF NEW.ipd_admission_id IS NOT NULL THEN
    SELECT * INTO a FROM public.ipd_admissions WHERE id = NEW.ipd_admission_id;
    IF a.patient_id IS NOT NULL THEN
      SELECT * INTO p FROM public.patients WHERE id = a.patient_id;
    END IF;
    IF p.id IS NULL AND a.registration_number IS NOT NULL THEN
      SELECT * INTO p FROM public.patients
       WHERE registration_number = a.registration_number AND hospital_id = a.hospital_id LIMIT 1;
    END IF;
  END IF;

  IF p.id IS NULL AND NEW.patient_reg_no IS NOT NULL AND NEW.patient_reg_no <> '' THEN
    SELECT * INTO p FROM public.patients
     WHERE registration_number = NEW.patient_reg_no AND hospital_id = NEW.hospital_id LIMIT 1;
  END IF;
  IF p.id IS NULL THEN RETURN NEW; END IF;

  NEW.patient_name := COALESCE(NULLIF(p.name,''), NEW.patient_name);
  NEW.patient_reg_no := COALESCE(NULLIF(p.registration_number,''), NEW.patient_reg_no);
  NEW.patient_age := COALESCE(NULLIF(p.age, 0), NULLIF(NEW.patient_age, 0));
  NEW.patient_gender := COALESCE(NULLIF(p.gender,''), NEW.patient_gender);
  NEW.patient_mobile := COALESCE(NULLIF(p.mobile,''), NEW.patient_mobile);
  NEW.patient_address := COALESCE(NULLIF(p.address,''), NEW.patient_address);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_lab_order_patient_details() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_sync_lab_order_patient_details ON public.lab_orders;
CREATE TRIGGER trg_sync_lab_order_patient_details
BEFORE INSERT OR UPDATE ON public.lab_orders
FOR EACH ROW EXECUTE FUNCTION public.sync_lab_order_patient_details();

-- Backfill existing records
UPDATE public.ipd_admissions a
SET age = COALESCE(NULLIF(p.age,0), NULLIF(a.age,0)),
    gender = COALESCE(NULLIF(p.gender,''), a.gender),
    contact_number = COALESCE(NULLIF(p.mobile,''), a.contact_number),
    patient_name = COALESCE(NULLIF(p.name,''), a.patient_name),
    blood_group = COALESCE(NULLIF(p.blood_group,''), a.blood_group),
    emergency_contact = COALESCE(NULLIF(p.emergency_contact,''), a.emergency_contact),
    patient_id = COALESCE(a.patient_id, p.id)
FROM public.patients p
WHERE (a.patient_id = p.id)
   OR (a.patient_id IS NULL AND a.registration_number = p.registration_number AND a.hospital_id = p.hospital_id);

UPDATE public.lab_orders l
SET patient_age = COALESCE(NULLIF(p.age,0), NULLIF(l.patient_age,0)),
    patient_gender = COALESCE(NULLIF(p.gender,''), l.patient_gender),
    patient_mobile = COALESCE(NULLIF(p.mobile,''), l.patient_mobile),
    patient_name = COALESCE(NULLIF(p.name,''), l.patient_name),
    patient_address = COALESCE(NULLIF(p.address,''), l.patient_address)
FROM public.patients p
WHERE l.patient_reg_no = p.registration_number AND l.hospital_id = p.hospital_id;
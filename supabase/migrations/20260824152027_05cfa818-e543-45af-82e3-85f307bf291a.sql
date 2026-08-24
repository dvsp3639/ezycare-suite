-- 1) Convert ALL open OP encounters for a patient when an IPD admission becomes active
CREATE OR REPLACE FUNCTION public.sync_opd_queue_on_ipd_admission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(NEW.status, 'Active') <> 'Active' THEN
    RETURN NEW;
  END IF;

  UPDATE public.appointments a
  SET status = 'Converted to IPD'
  WHERE a.hospital_id = NEW.hospital_id
    AND a.status IN ('Waiting', 'In Consultation')
    AND a.appointment_date >= (CURRENT_DATE - INTERVAL '7 days')
    AND (
      (NEW.patient_id IS NOT NULL AND a.patient_id = NEW.patient_id)
      OR (NEW.patient_id IS NULL AND NEW.registration_number IS NOT NULL
          AND a.registration_number = NEW.registration_number)
    );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_opd_queue_on_ipd_admission() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_sync_opd_queue_on_ipd_admission ON public.ipd_admissions;
CREATE TRIGGER trg_sync_opd_queue_on_ipd_admission
AFTER INSERT OR UPDATE OF status ON public.ipd_admissions
FOR EACH ROW EXECUTE FUNCTION public.sync_opd_queue_on_ipd_admission();

-- 2) Block a new OP encounter while the patient is an active inpatient
CREATE OR REPLACE FUNCTION public.block_opd_when_ipd_active()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _active int;
BEGIN
  IF NEW.status NOT IN ('Waiting', 'In Consultation') THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO _active
  FROM public.ipd_admissions i
  WHERE i.status = 'Active'
    AND i.hospital_id = NEW.hospital_id
    AND (
      (NEW.patient_id IS NOT NULL AND i.patient_id = NEW.patient_id)
      OR (NEW.patient_id IS NULL AND NEW.registration_number IS NOT NULL
          AND i.registration_number = NEW.registration_number)
    );

  IF _active > 0 THEN
    RAISE EXCEPTION 'Patient is currently admitted in IPD. Discharge the patient before booking a new OP visit.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.block_opd_when_ipd_active() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_block_opd_when_ipd_active ON public.appointments;
CREATE TRIGGER trg_block_opd_when_ipd_active
BEFORE INSERT ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.block_opd_when_ipd_active();

-- 3) Backfill: clear stale active OP entries for patients already admitted
UPDATE public.appointments a
SET status = 'Converted to IPD'
WHERE a.status IN ('Waiting', 'In Consultation')
  AND EXISTS (
    SELECT 1 FROM public.ipd_admissions i
    WHERE i.status = 'Active'
      AND i.hospital_id = a.hospital_id
      AND (i.patient_id = a.patient_id OR i.registration_number = a.registration_number)
  );
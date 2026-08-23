ALTER TABLE public.ipd_admissions
  ADD COLUMN IF NOT EXISTS appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_ipd_admissions_appointment ON public.ipd_admissions(appointment_id);

CREATE OR REPLACE FUNCTION public.link_ipd_admission_to_opd()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _appt_id uuid;
  _dup int;
BEGIN
  IF COALESCE(NEW.status, 'Active') <> 'Active' THEN
    RETURN NEW;
  END IF;

  IF NEW.patient_id IS NOT NULL THEN
    SELECT count(*) INTO _dup
    FROM public.ipd_admissions
    WHERE patient_id = NEW.patient_id AND status = 'Active';
    IF _dup > 0 THEN
      RAISE EXCEPTION 'Patient already has an active IPD admission';
    END IF;
  END IF;

  _appt_id := NEW.appointment_id;

  IF _appt_id IS NULL THEN
    SELECT a.id INTO _appt_id
    FROM public.appointments a
    WHERE a.hospital_id = NEW.hospital_id
      AND (
        (NEW.patient_id IS NOT NULL AND a.patient_id = NEW.patient_id)
        OR (NEW.registration_number IS NOT NULL AND a.registration_number = NEW.registration_number)
      )
      AND a.status IN ('Waiting', 'In Consultation')
      AND a.appointment_date >= (CURRENT_DATE - INTERVAL '2 days')
    ORDER BY a.appointment_date DESC, a.created_at DESC
    LIMIT 1;
  END IF;

  IF _appt_id IS NOT NULL THEN
    NEW.appointment_id := _appt_id;
    UPDATE public.appointments
    SET status = 'Converted to IPD'
    WHERE id = _appt_id
      AND status IN ('Waiting', 'In Consultation');
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_link_ipd_admission_to_opd ON public.ipd_admissions;
CREATE TRIGGER trg_link_ipd_admission_to_opd
BEFORE INSERT ON public.ipd_admissions
FOR EACH ROW EXECUTE FUNCTION public.link_ipd_admission_to_opd();
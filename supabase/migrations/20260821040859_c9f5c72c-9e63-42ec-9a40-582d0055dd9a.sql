CREATE TABLE IF NOT EXISTS public.problem_master (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  specialty text NOT NULL DEFAULT 'General',
  icon text NOT NULL DEFAULT '🩺',
  sort_order int NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS problem_master_name_specialty_key ON public.problem_master (lower(name), lower(specialty));
CREATE INDEX IF NOT EXISTS problem_master_specialty_idx ON public.problem_master (lower(specialty));
CREATE INDEX IF NOT EXISTS problem_master_name_trgm ON public.problem_master USING gin (name gin_trgm_ops);

GRANT SELECT ON public.problem_master TO authenticated;
GRANT ALL ON public.problem_master TO service_role;
ALTER TABLE public.problem_master ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated can read problem master" ON public.problem_master;
CREATE POLICY "Authenticated can read problem master" ON public.problem_master FOR SELECT TO authenticated USING (true);

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS chief_complaint text;

INSERT INTO public.problem_master (name, specialty, icon, sort_order) VALUES
('Knee Pain','Orthopedics','🦵',1),
('Joint Pain','Orthopedics','🦴',2),
('Back Pain','Orthopedics','🧍',3),
('Leg Pain','Orthopedics','🦵',4),
('Shoulder Pain','Orthopedics','💪',5),
('Neck Pain','Orthopedics','🧍',6),
('Fracture','Orthopedics','🦴',7),
('Injury / Trauma','Orthopedics','🩹',8),
('Sprain','Orthopedics','🩹',9),
('Swelling in Joint','Orthopedics','🦴',10),
('Fever','General Medicine','🌡️',1),
('Cough & Cold','General Medicine','🤧',2),
('Headache','General Medicine','🤕',3),
('Body Pain','General Medicine','🧍',4),
('Weakness / Fatigue','General Medicine','😩',5),
('Vomiting','General Medicine','🤮',6),
('Loose Motion','General Medicine','🚽',7),
('Stomach Pain','General Medicine','🤢',8),
('Giddiness','General Medicine','💫',9),
('High BP','General Medicine','🩸',10),
('Diabetes Follow-up','General Medicine','💉',11),
('Chest Pain','Cardiology','❤️',1),
('Palpitations','Cardiology','💓',2),
('Breathlessness','Cardiology','😮‍💨',3),
('High Blood Pressure','Cardiology','🩸',4),
('Swelling in Feet','Cardiology','🦶',5),
('Fainting','Cardiology','💫',6),
('Skin Rash','Dermatology','🧴',1),
('Itching','Dermatology','🖐️',2),
('Acne / Pimples','Dermatology','🧖',3),
('Hair Fall','Dermatology','💇',4),
('Fungal Infection','Dermatology','🦠',5),
('Dandruff','Dermatology','❄️',6),
('Skin Allergy','Dermatology','🌡️',7),
('Fever in Child','Pediatrics','🌡️',1),
('Cold & Cough','Pediatrics','🤧',2),
('Vaccination','Pediatrics','💉',3),
('Loose Motion','Pediatrics','🚽',4),
('Not Eating Well','Pediatrics','🍼',5),
('Stomach Pain','Pediatrics','🤢',6),
('Growth Check-up','Pediatrics','📏',7),
('Ear Pain','ENT','👂',1),
('Throat Pain','ENT','🗣️',2),
('Hearing Loss','ENT','👂',3),
('Nose Block','ENT','👃',4),
('Sinusitis','ENT','👃',5),
('Tonsillitis','ENT','🗣️',6),
('Vertigo','ENT','💫',7),
('Blurred Vision','Ophthalmology','👓',1),
('Eye Pain','Ophthalmology','👁️',2),
('Red Eye','Ophthalmology','👁️',3),
('Watering Eyes','Ophthalmology','💧',4),
('Cataract Check','Ophthalmology','👓',5),
('Headache','Neurology','🤕',1),
('Migraine','Neurology','🧠',2),
('Seizures','Neurology','⚡',3),
('Numbness','Neurology','🖐️',4),
('Memory Loss','Neurology','🧠',5),
('Tremors','Neurology','🤝',6),
('Menstrual Problem','Gynecology','🩸',1),
('Pregnancy Check-up','Gynecology','🤰',2),
('White Discharge','Gynecology','💧',3),
('Abdominal Pain','Gynecology','🤰',4),
('Infertility','Gynecology','👶',5),
('PCOD / PCOS','Gynecology','🩺',6),
('Burning Urination','Urology','🚻',1),
('Kidney Stone','Urology','🪨',2),
('Frequent Urination','Urology','🚻',3),
('Blood in Urine','Urology','🩸',4),
('Prostate Problem','Urology','🩺',5),
('Abdominal Pain','General Surgery','🤢',1),
('Hernia','General Surgery','🩹',2),
('Piles / Fissure','General Surgery','🩹',3),
('Abscess','General Surgery','🩹',4),
('Wound Dressing','General Surgery','🩹',5),
('Appendix Pain','General Surgery','🤢',6),
('Toothache','Dentistry','🦷',1),
('Bleeding Gums','Dentistry','🦷',2),
('Tooth Cleaning','Dentistry','🪥',3),
('Cavity','Dentistry','🦷',4),
('Breathlessness','Pulmonology','😮‍💨',1),
('Chronic Cough','Pulmonology','🫁',2),
('Asthma','Pulmonology','🫁',3),
('Chest Congestion','Pulmonology','🫁',4),
('Acidity','Gastroenterology','🔥',1),
('Constipation','Gastroenterology','🚽',2),
('Abdominal Pain','Gastroenterology','🤢',3),
('Jaundice','Gastroenterology','🟡',4),
('Liver Problem','Gastroenterology','🩺',5),
('General Check-up','General','🩺',1),
('Follow-up Visit','General','🔁',2),
('Health Package','General','📋',3),
('Second Opinion','General','💬',4)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.book_opd_appointment(_doctor_schedule_id uuid, _time_slot text, _appointment_date date, _patient_name text, _registration_number text, _patient_id uuid DEFAULT NULL::uuid, _opd_type text DEFAULT 'Normal'::text, _consultation_fee numeric DEFAULT 0, _payment_mode text DEFAULT 'Cash'::text, _payment_status text DEFAULT 'Paid'::text, _check_in_time text DEFAULT ''::text, _chief_complaint text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _hospital_id uuid;
  _sched record;
  _slot record;
  _token int;
  _appt_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO _sched FROM public.doctor_schedules WHERE id = _doctor_schedule_id;
  IF _sched IS NULL THEN
    RAISE EXCEPTION 'Doctor schedule not found';
  END IF;
  _hospital_id := _sched.hospital_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid() AND ur.hospital_id = _hospital_id
  ) AND NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Not allowed for this hospital';
  END IF;

  IF _appointment_date < (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'Cannot book an appointment in the past';
  END IF;

  IF _sched.schedule_date <> _appointment_date THEN
    RAISE EXCEPTION 'Selected slot does not belong to the chosen date';
  END IF;

  SELECT * INTO _slot FROM public.time_slots
  WHERE schedule_id = _doctor_schedule_id AND time = _time_slot
  FOR UPDATE;

  IF _slot IS NULL THEN
    RAISE EXCEPTION 'Time slot not available';
  END IF;
  IF COALESCE(_slot.is_active, true) = false THEN
    RAISE EXCEPTION 'This time slot is closed';
  END IF;
  IF COALESCE(_slot.booked_patients, 0) >= COALESCE(_slot.max_patients, 0) THEN
    RAISE EXCEPTION 'Token limit reached for % on this slot', _time_slot;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.hospital_id = _hospital_id
      AND a.appointment_date = _appointment_date
      AND a.registration_number = _registration_number
      AND lower(btrim(a.doctor_name)) = lower(btrim(_sched.doctor_name))
      AND a.status NOT IN ('Completed', 'Cancelled', 'No Show')
  ) THEN
    RAISE EXCEPTION 'Patient already has an active appointment with this doctor on %', to_char(_appointment_date, 'DD/MM/YYYY');
  END IF;

  SELECT COALESCE(MAX(token_no), 0) + 1 INTO _token
  FROM public.appointments
  WHERE hospital_id = _hospital_id AND appointment_date = _appointment_date;

  INSERT INTO public.appointments (
    hospital_id, token_no, patient_id, patient_name, registration_number,
    doctor_name, time_slot, opd_type, status, check_in_time,
    appointment_date, consultation_fee, payment_mode, payment_status, chief_complaint
  ) VALUES (
    _hospital_id, _token, _patient_id, _patient_name, _registration_number,
    _sched.doctor_name, _time_slot, _opd_type, 'Waiting', _check_in_time,
    _appointment_date, _consultation_fee, _payment_mode, _payment_status, NULLIF(btrim(COALESCE(_chief_complaint,'')), '')
  ) RETURNING id INTO _appt_id;

  UPDATE public.time_slots
  SET booked_patients = COALESCE(booked_patients, 0) + 1
  WHERE id = _slot.id;

  RETURN jsonb_build_object(
    'appointment_id', _appt_id,
    'token_no', _token,
    'doctor_name', _sched.doctor_name,
    'appointment_date', _appointment_date,
    'time_slot', _time_slot
  );
END;
$function$;
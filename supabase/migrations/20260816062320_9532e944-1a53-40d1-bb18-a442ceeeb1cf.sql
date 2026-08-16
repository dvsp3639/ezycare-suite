CREATE OR REPLACE FUNCTION public.book_opd_appointment(
  _doctor_schedule_id uuid,
  _time_slot text,
  _appointment_date date,
  _patient_name text,
  _registration_number text,
  _patient_id uuid DEFAULT NULL,
  _opd_type text DEFAULT 'Normal',
  _consultation_fee numeric DEFAULT 0,
  _payment_mode text DEFAULT 'Cash',
  _payment_status text DEFAULT 'Paid',
  _check_in_time text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    appointment_date, consultation_fee, payment_mode, payment_status
  ) VALUES (
    _hospital_id, _token, _patient_id, _patient_name, _registration_number,
    _sched.doctor_name, _time_slot, _opd_type, 'Waiting', _check_in_time,
    _appointment_date, _consultation_fee, _payment_mode, _payment_status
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
$$;

REVOKE ALL ON FUNCTION public.book_opd_appointment(uuid, text, date, text, text, uuid, text, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_opd_appointment(uuid, text, date, text, text, uuid, text, numeric, text, text, text) TO authenticated;
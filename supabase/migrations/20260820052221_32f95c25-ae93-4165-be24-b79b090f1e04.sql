UPDATE public.daycare_sessions s
SET patient_id = COALESCE(s.patient_id, p.id),
    age = COALESCE(s.age, p.age),
    gender = COALESCE(NULLIF(s.gender, ''), p.gender),
    mobile = COALESCE(NULLIF(s.mobile, ''), p.mobile)
FROM public.patients p
WHERE p.registration_number = s.registration_number
  AND p.hospital_id = s.hospital_id
  AND (s.patient_id IS NULL OR s.age IS NULL OR COALESCE(s.gender,'') = '' OR COALESCE(s.mobile,'') = '');
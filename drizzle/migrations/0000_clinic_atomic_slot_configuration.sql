CREATE OR REPLACE FUNCTION public.save_clinic_slot_config(_schedule_id uuid, _schedule_date date, _available_from text, _available_to text, _slots jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE s public.doctor_schedules; item jsonb; existing public.time_slots; n integer; occupied integer;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please sign in before saving slots'; END IF;
 SELECT * INTO s FROM public.doctor_schedules WHERE id=_schedule_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Doctor schedule is missing or not accessible'; END IF;
 IF s.schedule_date<>_schedule_date THEN RAISE EXCEPTION 'Schedule date changed. Reopen Manage Slots'; END IF;
 IF s.schedule_date<(now() AT TIME ZONE 'Asia/Kolkata')::date THEN RAISE EXCEPTION 'Past schedules are read only'; END IF;
 IF jsonb_typeof(_slots) IS DISTINCT FROM 'array' OR jsonb_array_length(_slots)=0 THEN RAISE EXCEPTION 'At least one slot is required'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_slots) x WHERE coalesce(x->>'time','') !~ '^(1[0-2]|[1-9]):(00|30) (AM|PM)$' OR coalesce(x->>'maxPatients','') !~ '^[1-9][0-9]*$') THEN RAISE EXCEPTION 'Use 30-minute windows and positive whole-number token limits'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_slots) x GROUP BY x->>'time' HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate slots are not allowed'; END IF;
 PERFORM 1 FROM public.time_slots WHERE schedule_id=s.id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.time_slots t WHERE t.schedule_id=s.id GROUP BY t.time HAVING count(*)>1) THEN RAISE EXCEPTION 'This schedule contains duplicate slots. Ask the hospital administrator to review it'; END IF;
 IF EXISTS(SELECT 1 FROM public.time_slots t WHERE t.schedule_id=s.id AND coalesce(t.booked_patients,0)>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_slots) x WHERE x->>'time'=t.time)) THEN RAISE EXCEPTION 'A booked slot cannot be removed. Keep it in the schedule'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(_slots) LOOP
  n:=(item->>'maxPatients')::integer;
  SELECT * INTO existing FROM public.time_slots WHERE schedule_id=s.id AND time=item->>'time';
  IF FOUND THEN
   IF existing.hospital_id<>s.hospital_id THEN RAISE EXCEPTION 'Slot hospital does not match schedule'; END IF;
   occupied:=coalesce(existing.booked_patients,0);
   IF n<occupied THEN RAISE EXCEPTION 'Token limit cannot be lower than existing bookings'; END IF;
   UPDATE public.time_slots SET max_patients=n,is_active=true WHERE id=existing.id;
  ELSE
   INSERT INTO public.time_slots(hospital_id,schedule_id,time,max_patients,booked_patients,is_active) VALUES(s.hospital_id,s.id,item->>'time',n,0,true);
  END IF;
 END LOOP;
 UPDATE public.time_slots t SET is_active=false WHERE t.schedule_id=s.id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_slots) x WHERE x->>'time'=t.time);
 UPDATE public.doctor_schedules SET available_from=_available_from,available_to=_available_to WHERE id=s.id;
END; $$;
REVOKE ALL ON FUNCTION public.save_clinic_slot_config(uuid,date,text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_clinic_slot_config(uuid,date,text,text,jsonb) TO authenticated;
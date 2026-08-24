ALTER TABLE public.bed_transfers
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS from_ward_id uuid,
  ADD COLUMN IF NOT EXISTS from_bed_id uuid,
  ADD COLUMN IF NOT EXISTS to_ward_id uuid,
  ADD COLUMN IF NOT EXISTS to_bed_id uuid,
  ADD COLUMN IF NOT EXISTS charge_per_day numeric;

CREATE OR REPLACE FUNCTION public.transfer_ipd_bed(
  _admission_id uuid,
  _to_bed_id uuid,
  _reason text DEFAULT NULL,
  _notes text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _adm public.ipd_admissions%ROWTYPE;
  _bed public.beds%ROWTYPE;
  _ward public.wards%ROWTYPE;
  _claimed int;
  _by text;
  _transfer_id uuid;
BEGIN
  SELECT * INTO _adm FROM public.ipd_admissions WHERE id = _admission_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admission not found');
  END IF;
  IF _adm.status = 'Discharged' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Patient is already discharged');
  END IF;

  SELECT * INTO _bed FROM public.beds WHERE id = _to_bed_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Destination bed not found');
  END IF;
  IF _bed.id = _adm.bed_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Patient is already in this bed');
  END IF;
  IF _bed.hospital_id IS DISTINCT FROM _adm.hospital_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bed belongs to another hospital');
  END IF;

  SELECT * INTO _ward FROM public.wards WHERE id = _bed.ward_id;

  -- Atomically claim the destination bed (guards against double-booking)
  UPDATE public.beds
     SET status = 'Occupied', patient_id = _adm.patient_id, admission_id = _adm.id
   WHERE id = _to_bed_id AND status = 'Available';
  GET DIAGNOSTICS _claimed = ROW_COUNT;
  IF _claimed = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'That bed is no longer available');
  END IF;

  -- Release the old bed
  IF _adm.bed_id IS NOT NULL THEN
    UPDATE public.beds
       SET status = 'Available', patient_id = NULL, admission_id = NULL
     WHERE id = _adm.bed_id;
  END IF;

  UPDATE public.ipd_admissions
     SET ward_id = _bed.ward_id,
         ward_name = COALESCE(_ward.name, ward_name),
         bed_id = _bed.id,
         bed_number = _bed.bed_number,
         updated_at = now()
   WHERE id = _adm.id;

  SELECT COALESCE(NULLIF(p.full_name, ''), u.email, 'System')
    INTO _by
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
   WHERE u.id = auth.uid();

  INSERT INTO public.bed_transfers (
    hospital_id, admission_id, patient_name,
    from_ward, from_bed, to_ward, to_bed,
    from_ward_id, from_bed_id, to_ward_id, to_bed_id,
    reason, notes, charge_per_day, transfer_date, transferred_by
  ) VALUES (
    _adm.hospital_id, _adm.id, _adm.patient_name,
    _adm.ward_name, _adm.bed_number, _ward.name, _bed.bed_number,
    _adm.ward_id, _adm.bed_id, _bed.ward_id, _bed.id,
    NULLIF(_reason, ''), NULLIF(_notes, ''), _ward.charge_per_day, now(), COALESCE(_by, 'System')
  ) RETURNING id INTO _transfer_id;

  RETURN jsonb_build_object(
    'success', true,
    'transfer_id', _transfer_id,
    'ward_id', _bed.ward_id,
    'ward_name', _ward.name,
    'bed_id', _bed.id,
    'bed_number', _bed.bed_number,
    'charge_per_day', _ward.charge_per_day
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_ipd_bed(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_ipd_bed(uuid, uuid, text, text) TO authenticated;
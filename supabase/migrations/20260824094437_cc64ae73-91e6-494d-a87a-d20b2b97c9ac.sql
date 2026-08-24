ALTER TABLE public.discharge_summaries
  ADD COLUMN IF NOT EXISTS discharge_medicines jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS additional_instructions text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'Final',
  ADD COLUMN IF NOT EXISTS discharged_by uuid,
  ADD COLUMN IF NOT EXISTS discharged_by_name text,
  ADD COLUMN IF NOT EXISTS discharged_at timestamptz;

DELETE FROM public.discharge_summaries a
USING public.discharge_summaries b
WHERE a.admission_id = b.admission_id AND a.ctid < b.ctid;

CREATE UNIQUE INDEX IF NOT EXISTS discharge_summaries_admission_uidx
  ON public.discharge_summaries (admission_id);

CREATE OR REPLACE FUNCTION public.save_ipd_discharge(
  _admission_id uuid,
  _payload jsonb,
  _finalize boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _adm public.ipd_admissions%ROWTYPE;
  _hid uuid;
  _uid uuid := auth.uid();
  _uname text;
  _now timestamptz := now();
  _row public.discharge_summaries%ROWTYPE;
BEGIN
  IF _uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  SELECT * INTO _adm FROM public.ipd_admissions WHERE id = _admission_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Admission not found');
  END IF;

  _hid := _adm.hospital_id;
  IF public.get_user_hospital_id(_uid) IS DISTINCT FROM _hid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not allowed');
  END IF;

  SELECT full_name INTO _uname FROM public.profiles WHERE id = _uid;

  IF _finalize AND _adm.status <> 'Active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Patient is already discharged');
  END IF;

  INSERT INTO public.discharge_summaries AS d (
    hospital_id, admission_id, discharge_date, condition_at_discharge, final_diagnosis,
    treatment_summary, follow_up_date, follow_up_instructions, medications_on_discharge,
    discharge_medicines, additional_instructions, status,
    discharged_by, discharged_by_name, discharged_at,
    total_bill, paid_amount, payment_status
  ) VALUES (
    _hid, _admission_id, _now,
    NULLIF(_payload->>'condition_at_discharge',''),
    NULLIF(_payload->>'final_diagnosis',''),
    NULLIF(_payload->>'treatment_summary',''),
    NULLIF(_payload->>'follow_up_date','')::date,
    NULLIF(_payload->>'follow_up_instructions',''),
    NULLIF(_payload->>'medications_on_discharge',''),
    COALESCE(_payload->'discharge_medicines', '[]'::jsonb),
    NULLIF(_payload->>'additional_instructions',''),
    CASE WHEN _finalize THEN 'Final' ELSE 'Draft' END,
    CASE WHEN _finalize THEN _uid ELSE NULL END,
    CASE WHEN _finalize THEN _uname ELSE NULL END,
    CASE WHEN _finalize THEN _now ELSE NULL END,
    COALESCE((_payload->>'total_bill')::numeric, 0), 0, 'Pending'
  )
  ON CONFLICT (admission_id) DO UPDATE SET
    condition_at_discharge = EXCLUDED.condition_at_discharge,
    final_diagnosis = EXCLUDED.final_diagnosis,
    treatment_summary = EXCLUDED.treatment_summary,
    follow_up_date = EXCLUDED.follow_up_date,
    follow_up_instructions = EXCLUDED.follow_up_instructions,
    medications_on_discharge = EXCLUDED.medications_on_discharge,
    discharge_medicines = EXCLUDED.discharge_medicines,
    additional_instructions = EXCLUDED.additional_instructions,
    total_bill = EXCLUDED.total_bill,
    status = CASE WHEN _finalize THEN 'Final' ELSE d.status END,
    discharge_date = CASE WHEN _finalize THEN _now ELSE d.discharge_date END,
    discharged_by = CASE WHEN _finalize THEN _uid ELSE d.discharged_by END,
    discharged_by_name = CASE WHEN _finalize THEN _uname ELSE d.discharged_by_name END,
    discharged_at = CASE WHEN _finalize THEN _now ELSE d.discharged_at END
  WHERE d.status <> 'Final' OR _finalize = false
  RETURNING * INTO _row;

  IF _row.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Discharge summary already finalised');
  END IF;

  IF _finalize THEN
    UPDATE public.ipd_admissions
      SET status = 'Discharged', discharge_date = _now, updated_at = _now
      WHERE id = _admission_id;

    UPDATE public.beds
      SET status = 'Available', patient_id = NULL, admission_id = NULL
      WHERE hospital_id = _hid
        AND (id = _adm.bed_id OR admission_id = _admission_id);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'id', _row.id,
    'status', _row.status,
    'discharge_date', _row.discharge_date,
    'discharged_by_name', _row.discharged_by_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_ipd_discharge(uuid, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_ipd_discharge(uuid, jsonb, boolean) TO authenticated;
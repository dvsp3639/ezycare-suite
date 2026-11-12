CREATE TABLE public.ipd_observations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),hospital_id uuid NOT NULL REFERENCES public.hospitals(id),admission_id uuid NOT NULL REFERENCES public.ipd_admissions(id) ON DELETE RESTRICT,patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,bp text,pulse numeric,temperature numeric,respiratory_rate numeric,spo2 numeric,weight numeric,height numeric,blood_glucose numeric,notes text,recorded_at timestamptz NOT NULL DEFAULT now(),recorded_by uuid NOT NULL,request_id uuid NOT NULL,UNIQUE(hospital_id,request_id));
GRANT SELECT ON public.ipd_observations TO authenticated;
GRANT ALL ON public.ipd_observations TO service_role;
ALTER TABLE public.ipd_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY ipd_observations_read ON public.ipd_observations FOR SELECT TO authenticated USING(hospital_id=public.get_user_hospital_id(auth.uid()));
CREATE TABLE public.ipd_medication_administrations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),hospital_id uuid NOT NULL REFERENCES public.hospitals(id),admission_id uuid NOT NULL REFERENCES public.ipd_admissions(id) ON DELETE RESTRICT,patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,order_item_id uuid NOT NULL REFERENCES public.prescription_order_items(id) ON DELETE RESTRICT,scheduled_at timestamptz NOT NULL,status text NOT NULL CHECK(status IN ('Administered','Missed','Delayed','Held')),reason text,recorded_at timestamptz NOT NULL DEFAULT now(),recorded_by uuid NOT NULL,request_id uuid NOT NULL,UNIQUE(order_item_id,scheduled_at),UNIQUE(hospital_id,request_id));
GRANT SELECT ON public.ipd_medication_administrations TO authenticated;
GRANT ALL ON public.ipd_medication_administrations TO service_role;
ALTER TABLE public.ipd_medication_administrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY ipd_mar_read ON public.ipd_medication_administrations FOR SELECT TO authenticated USING(hospital_id=public.get_user_hospital_id(auth.uid()));
CREATE OR REPLACE FUNCTION public.record_ipd_observation(_admission_id uuid,_values jsonb,_request_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.ipd_admissions;v uuid;oxygen numeric;rate numeric;
BEGIN
 SELECT * INTO a FROM public.ipd_admissions WHERE id=_admission_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Admission not found'; END IF;
 PERFORM public.ipd_require_permission(a.hospital_id,'nursing');
 IF a.status<>'Active' THEN RAISE EXCEPTION 'This admission is closed'; END IF;
 SELECT id INTO v FROM public.ipd_observations WHERE hospital_id=a.hospital_id AND request_id=_request_id AND admission_id=a.id;
 IF FOUND THEN RETURN jsonb_build_object('success',true,'id',v,'already_recorded',true); END IF;
 oxygen:=NULLIF(_values->>'spo2','')::numeric;rate:=NULLIF(_values->>'pulse','')::numeric;
 IF oxygen IS NOT NULL AND (oxygen<0 OR oxygen>100 OR oxygen::text IN ('NaN','Infinity','-Infinity')) THEN RAISE EXCEPTION 'Oxygen saturation must be between 0 and 100'; END IF;
 IF rate IS NOT NULL AND (rate<=0 OR rate::text IN ('NaN','Infinity','-Infinity')) THEN RAISE EXCEPTION 'Pulse must be positive'; END IF;
 INSERT INTO public.ipd_observations(hospital_id,admission_id,patient_id,bp,pulse,temperature,respiratory_rate,spo2,weight,height,blood_glucose,notes,recorded_by,request_id)
 VALUES(a.hospital_id,a.id,a.patient_id,NULLIF(_values->>'bp',''),rate,NULLIF(_values->>'temperature','')::numeric,NULLIF(_values->>'respiratory_rate','')::numeric,oxygen,NULLIF(_values->>'weight','')::numeric,NULLIF(_values->>'height','')::numeric,NULLIF(_values->>'blood_glucose','')::numeric,_values->>'notes',auth.uid(),_request_id) RETURNING id INTO v;
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(a.hospital_id,a.id,'VITALS_RECORDED',auth.uid(),jsonb_build_object('observation_id',v));
 RETURN jsonb_build_object('success',true,'id',v);
END; $$;
REVOKE ALL ON FUNCTION public.record_ipd_observation(uuid,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_ipd_observation(uuid,jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.record_ipd_medication_administration(_admission_id uuid,_order_item_id uuid,_scheduled_at timestamptz,_status text,_reason text,_request_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.ipd_admissions;v uuid;item public.prescription_order_items;ord public.prescription_orders;existing public.ipd_medication_administrations;
BEGIN
 SELECT * INTO a FROM public.ipd_admissions WHERE id=_admission_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Admission not found'; END IF;
 PERFORM public.ipd_require_permission(a.hospital_id,'nursing');
 SELECT * INTO existing FROM public.ipd_medication_administrations WHERE hospital_id=a.hospital_id AND request_id=_request_id;
 IF FOUND THEN
  IF existing.admission_id<>a.id OR existing.order_item_id<>_order_item_id OR existing.scheduled_at<>_scheduled_at OR existing.status<>_status OR existing.reason IS DISTINCT FROM NULLIF(btrim(_reason),'') THEN RAISE EXCEPTION 'Medication retry details differ from the recorded dose'; END IF;
  RETURN jsonb_build_object('success',true,'id',existing.id,'already_recorded',true);
 END IF;
 IF a.status<>'Active' THEN RAISE EXCEPTION 'This admission is closed'; END IF;
 SELECT * INTO item FROM public.prescription_order_items WHERE id=_order_item_id AND hospital_id=a.hospital_id;
 IF NOT FOUND OR item.status='Cancelled' THEN RAISE EXCEPTION 'Select a valid medication order'; END IF;
 SELECT * INTO ord FROM public.prescription_orders WHERE id=item.order_id AND admission_id=a.id AND hospital_id=a.hospital_id;
 IF NOT FOUND OR ord.status='Cancelled' THEN RAISE EXCEPTION 'Medication order is not valid for this admission'; END IF;
 IF _status IS NULL OR _status NOT IN ('Administered','Missed','Delayed','Held') OR _scheduled_at IS NULL OR _request_id IS NULL THEN RAISE EXCEPTION 'Select a scheduled dose and valid administration status'; END IF;
 IF _status<>'Administered' AND NULLIF(btrim(_reason),'') IS NULL THEN RAISE EXCEPTION 'A reason is required for missed, delayed or held medication'; END IF;
 IF _status='Administered' AND _scheduled_at>now()+interval '5 minutes' THEN RAISE EXCEPTION 'A future dose cannot be recorded as administered'; END IF;
 IF EXISTS(SELECT 1 FROM public.ipd_medication_administrations WHERE order_item_id=item.id AND scheduled_at=_scheduled_at) THEN RAISE EXCEPTION 'This scheduled dose has already been recorded'; END IF;
 INSERT INTO public.ipd_medication_administrations(hospital_id,admission_id,patient_id,order_item_id,scheduled_at,status,reason,recorded_by,request_id) VALUES(a.hospital_id,a.id,a.patient_id,item.id,_scheduled_at,_status,NULLIF(btrim(_reason),''),auth.uid(),_request_id) RETURNING id INTO v;
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(a.hospital_id,a.id,'MEDICATION_DOSE_RECORDED',auth.uid(),jsonb_build_object('administration_id',v,'status',_status,'reason',_reason));
 RETURN jsonb_build_object('success',true,'id',v);
END; $$;
REVOKE ALL ON FUNCTION public.record_ipd_medication_administration(uuid,uuid,timestamptz,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_ipd_medication_administration(uuid,uuid,timestamptz,text,text,uuid) TO authenticated;
COMMENT ON TABLE public.ipd_observations IS 'Admission-linked IPD observations separate from mandatory appointment-linked OPD vitals; no competing financial ledger.';
COMMENT ON TABLE public.ipd_medication_administrations IS 'Immutable scheduled-dose records linked to valid existing doctor medication order items.';
-- Phase 2. Additive workflow state; no historical backfill or deletion.
CREATE TABLE public.pharmacy_operation_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id uuid NOT NULL, operation text NOT NULL,
 request_id uuid NOT NULL, payload jsonb NOT NULL, response jsonb, actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(hospital_id,operation,request_id)
);
GRANT SELECT ON public.pharmacy_operation_requests TO authenticated;
GRANT ALL ON public.pharmacy_operation_requests TO service_role;
ALTER TABLE public.pharmacy_operation_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY pharmacy_request_read ON public.pharmacy_operation_requests FOR SELECT TO authenticated USING(public.user_in_hospital(auth.uid(),hospital_id));
CREATE TABLE public.pharmacy_audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id uuid NOT NULL, actor_id uuid,
 actor_name text NOT NULL DEFAULT '', action text NOT NULL, source_table text NOT NULL, source_id uuid NOT NULL,
 reason text NOT NULL, before_values jsonb, after_values jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pharmacy_audit_events TO authenticated;
GRANT ALL ON public.pharmacy_audit_events TO service_role;
ALTER TABLE public.pharmacy_audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY pharmacy_audit_read ON public.pharmacy_audit_events FOR SELECT TO authenticated USING(public.user_in_hospital(auth.uid(),hospital_id));
ALTER TABLE public.prescription_orders ADD COLUMN IF NOT EXISTS pharmacy_request_id uuid;
ALTER TABLE public.prescription_orders ADD COLUMN IF NOT EXISTS prescription_payload jsonb;
CREATE UNIQUE INDEX pharmacy_prescription_request ON public.prescription_orders(hospital_id,pharmacy_request_id) WHERE pharmacy_request_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.pharmacy_require_permission(_hospital uuid, _operation text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR _hospital IS NULL OR NOT public.user_in_hospital(auth.uid(),_hospital) THEN RAISE EXCEPTION 'Hospital access denied' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND
  (r.role='super_admin' OR (r.hospital_id=_hospital AND (r.role='hospital_admin' OR
    (_operation='prescribe' AND r.role='doctor') OR (_operation IN ('sell','return','dispense') AND r.role='pharmacist') OR
    (_operation='read') OR (_operation IN ('procure','adjust_request','settle') AND r.role='staff' AND EXISTS(
      SELECT 1 FROM public.user_module_permissions m WHERE m.user_id=r.user_id AND m.hospital_id=_hospital AND m.module_id=CASE WHEN _operation='settle' THEN 'accounts' ELSE 'inventory' END))
  )))) THEN RAISE EXCEPTION 'Not authorized for this Pharmacy operation' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.pharmacy_require_permission(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pharmacy_require_permission(uuid,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.pharmacy_actor_name() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT COALESCE((SELECT full_name FROM public.profiles WHERE user_id=auth.uid() LIMIT 1),'') $$;
REVOKE ALL ON FUNCTION public.pharmacy_actor_name() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pharmacy_actor_name() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.pharmacy_log(_hospital uuid,_action text,_table text,_id uuid,_reason text,_before jsonb,_after jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 INSERT INTO public.pharmacy_audit_events(hospital_id,actor_id,actor_name,action,source_table,source_id,reason,before_values,after_values)
 VALUES(_hospital,auth.uid(),public.pharmacy_actor_name(),_action,_table,_id,_reason,_before,_after)
$$;
REVOKE ALL ON FUNCTION public.pharmacy_log(uuid,text,text,uuid,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pharmacy_log(uuid,text,text,uuid,text,jsonb,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.pharmacy_save_prescription(_source text,_encounter_id uuid,_items jsonb,_diagnosis text,_request_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h uuid;p uuid;patient text;reg text;mobile text;doctor text;diagnosis text;ward text;
 o public.prescription_orders; old_o jsonb; it jsonb; v uuid; payload jsonb; req public.pharmacy_operation_requests; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR _request_id IS NULL THEN RAISE EXCEPTION 'Sign in and supply a prescription request identity'; END IF;
 IF _source='OPD' THEN
  SELECT hospital_id,patient_id,patient_name,registration_number,doctor_name INTO h,p,patient,reg,doctor FROM public.appointments WHERE id=_encounter_id;
 ELSIF _source='IPD' THEN
  SELECT hospital_id,patient_id,patient_name,registration_number,admitting_doctor,ward_name||' / '||bed_number INTO h,p,patient,reg,doctor,ward FROM public.ipd_admissions WHERE id=_encounter_id AND status='Active';
 ELSIF _source='Day Care' THEN
  SELECT hospital_id,patient_id,patient_name,registration_number,doctor_name INTO h,p,patient,reg,doctor FROM public.daycare_sessions WHERE id=_encounter_id AND status NOT IN ('Completed','Cancelled');
 ELSE RAISE EXCEPTION 'Invalid prescription source'; END IF;
 PERFORM public.pharmacy_require_permission(h,'prescribe');
 IF p IS NULL OR NOT EXISTS(SELECT 1 FROM public.patients WHERE id=p AND hospital_id=h) THEN RAISE EXCEPTION 'Patient encounter ownership is invalid'; END IF;
 SELECT patients.mobile INTO mobile FROM public.patients WHERE id=p;
 IF jsonb_typeof(_items) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid prescription items'; END IF;
 FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
  IF NULLIF(btrim(it->>'medicine_name'),'') IS NULL OR (it->>'quantity') IS NULL OR (it->>'quantity')::numeric<=0 OR (it->>'quantity')::numeric::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Medicine name and positive quantity are required'; END IF;
  v:=NULLIF(it->>'medicine_id','')::uuid;
  IF v IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.medicines WHERE id=v AND hospital_id=h) THEN RAISE EXCEPTION 'Medicine belongs to another hospital'; END IF;
 END LOOP;
 payload:=jsonb_build_object('source',_source,'encounter',_encounter_id,'items',_items,'diagnosis',COALESCE(_diagnosis,''));
 PERFORM pg_advisory_xact_lock(hashtextextended(h::text||_source||_encounter_id::text,110));
 SELECT * INTO req FROM public.pharmacy_operation_requests WHERE hospital_id=h AND operation='prescribe' AND request_id=_request_id;
 IF FOUND THEN
  IF req.payload<>payload THEN RAISE EXCEPTION 'Prescription retry content changed'; END IF;
  RETURN req.response;
 END IF;
 IF _source='OPD' THEN SELECT * INTO o FROM public.prescription_orders WHERE appointment_id=_encounter_id FOR UPDATE; END IF;
 IF o.id IS NOT NULL THEN
  IF o.prescription_payload=payload THEN RETURN jsonb_build_object('order_id',o.id,'status',o.status,'updated',false); END IF;
  IF o.status<>'Pending' OR EXISTS(SELECT 1 FROM public.prescription_order_items WHERE order_id=o.id AND quantity_dispensed>0) THEN RAISE EXCEPTION 'Accepted prescription history cannot be replaced; use an authorized clinical correction'; END IF;
  old_o:=to_jsonb(o);
  -- Retain every old line as cancelled history, never delete/recreate accepted lines.
  UPDATE public.prescription_order_items SET status='Cancelled',cancel_reason='Superseded by doctor prescription revision',cancelled_at=now(),cancelled_by=auth.uid(),cancelled_by_name=public.pharmacy_actor_name() WHERE order_id=o.id AND status<>'Cancelled';
  UPDATE public.prescription_orders SET diagnosis=COALESCE(_diagnosis,''),prescription_payload=payload,updated_at=now(),status=CASE WHEN jsonb_array_length(_items)=0 THEN 'Cancelled' ELSE 'Pending' END WHERE id=o.id RETURNING * INTO o;
 ELSE
  IF jsonb_array_length(_items)=0 THEN RETURN jsonb_build_object('order_id',NULL,'status','None','updated',false); END IF;
  INSERT INTO public.prescription_orders(hospital_id,patient_id,patient_name,registration_number,mobile,doctor_name,diagnosis,source,appointment_id,admission_id,daycare_session_id,ward_bed,ordered_by,ordered_by_name,pharmacy_request_id,prescription_payload)
  VALUES(h,p,patient,reg,COALESCE(mobile,''),COALESCE(doctor,''),COALESCE(_diagnosis,''),_source,CASE WHEN _source='OPD' THEN _encounter_id END,CASE WHEN _source='IPD' THEN _encounter_id END,CASE WHEN _source='Day Care' THEN _encounter_id END,COALESCE(ward,''),auth.uid(),public.pharmacy_actor_name(),_request_id,payload) RETURNING * INTO o;
 END IF;
 FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
  INSERT INTO public.prescription_order_items(hospital_id,order_id,medicine_id,medicine_name,dosage,route,frequency,duration,instructions,quantity)
  VALUES(h,o.id,NULLIF(it->>'medicine_id','')::uuid,btrim(it->>'medicine_name'),COALESCE(it->>'dosage',''),COALESCE(it->>'route',''),COALESCE(it->>'frequency',''),COALESCE(it->>'duration',''),COALESCE(it->>'instructions',''),(it->>'quantity')::numeric);
 END LOOP;
 result:=jsonb_build_object('order_id',o.id,'status',o.status,'updated',true,'items',jsonb_array_length(_items));
 INSERT INTO public.pharmacy_operation_requests(hospital_id,operation,request_id,payload,response,actor_id) VALUES(h,'prescribe',_request_id,payload,result,auth.uid());
 PERFORM public.pharmacy_log(h,'PRESCRIPTION_SAVED','prescription_orders',o.id,'Doctor-authorized encounter prescription',old_o,to_jsonb(o));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.pharmacy_save_prescription(text,uuid,jsonb,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pharmacy_save_prescription(text,uuid,jsonb,text,uuid) TO authenticated;
-- Preserve legacy OPD signature, with content-derived replay identity and exact encounter checks.
CREATE OR REPLACE FUNCTION public.upsert_prescription_order(_appointment_id uuid,_items jsonb,_diagnosis text DEFAULT '') RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT public.pharmacy_save_prescription('OPD',_appointment_id,_items,_diagnosis,md5(_appointment_id::text||_items::text||COALESCE(_diagnosis,''))::uuid)
$$;
REVOKE ALL ON FUNCTION public.upsert_prescription_order(uuid,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.upsert_prescription_order(uuid,jsonb,text) TO authenticated;

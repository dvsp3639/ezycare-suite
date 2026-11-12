ALTER TABLE public.discharge_summaries ADD COLUMN approved_by uuid, ADD COLUMN approved_at timestamptz, ADD COLUMN approved_payload jsonb, ADD COLUMN due_approved_by uuid, ADD COLUMN due_reason text, ADD COLUMN due_amount numeric, ADD COLUMN collection_status text;
CREATE OR REPLACE FUNCTION public.ipd_discharge_clinical_payload(_payload jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT _payload - ARRAY['total_bill','paid_amount','payment_status','due_reason']; $$;
CREATE OR REPLACE FUNCTION public.approve_ipd_discharge(_admission_id uuid,_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.ipd_admissions;result jsonb;
BEGIN
 SELECT * INTO a FROM public.ipd_admissions WHERE id=_admission_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Admission not found'; END IF;
 PERFORM public.ipd_require_permission(a.hospital_id,'read');
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND hospital_id=a.hospital_id AND role='doctor') THEN RAISE EXCEPTION 'A hospital doctor must sign and approve the discharge'; END IF;
 IF a.status<>'Active' OR NULLIF(btrim(_payload->>'final_diagnosis'),'') IS NULL OR NULLIF(btrim(_payload->>'treatment_summary'),'') IS NULL THEN RAISE EXCEPTION 'Complete the diagnosis and treatment summary before approval'; END IF;
 result:=public.save_ipd_discharge(_admission_id,_payload,false);
 IF COALESCE((result->>'success')::boolean,false)=false THEN RAISE EXCEPTION 'Discharge draft could not be saved'; END IF;
 UPDATE public.discharge_summaries SET approved_by=auth.uid(),approved_at=now(),approved_payload=public.ipd_discharge_clinical_payload(_payload) WHERE admission_id=a.id AND status='Draft';
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(a.hospital_id,a.id,'DISCHARGE_DOCTOR_APPROVED',auth.uid(),jsonb_build_object('summary_id',result->>'id'));
 RETURN jsonb_build_object('success',true);
END; $$;
REVOKE ALL ON FUNCTION public.approve_ipd_discharge(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.approve_ipd_discharge(uuid,jsonb) TO authenticated;
DO $discharge_guard$
DECLARE definition text;prefix text;
BEGIN
 SELECT pg_get_functiondef('public.save_ipd_discharge(uuid,jsonb,boolean)'::regprocedure) INTO definition;
 prefix:='IF _finalize THEN
 PERFORM 1 FROM public.ipd_admissions WHERE id=_admission_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.discharge_summaries WHERE admission_id=_admission_id AND status=''Draft'' AND approved_by IS NOT NULL AND approved_payload=public.ipd_discharge_clinical_payload(_payload)) THEN RAISE EXCEPTION ''The hospital doctor must approve this discharge summary before completion''; END IF;
 PERFORM 1 FROM public.beds WHERE id=(SELECT bed_id FROM public.ipd_admissions WHERE id=_admission_id) FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.ipd_admissions other_admission WHERE other_admission.status=''Active'' AND other_admission.id<>_admission_id AND other_admission.bed_id=(SELECT bed_id FROM public.ipd_admissions WHERE id=_admission_id)) OR NOT EXISTS(SELECT 1 FROM public.beds WHERE admission_id=_admission_id AND status=''Occupied'') THEN RAISE EXCEPTION ''Bed occupancy conflicts require administrator reconciliation before discharge''; END IF;
 PERFORM 1 FROM public.ipd_bills WHERE admission_id=_admission_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.ipd_bills WHERE admission_id=_admission_id AND finalized_at IS NOT NULL AND status<>''CANCELLED'') THEN RAISE EXCEPTION ''Finalize the existing IPD bill before completing discharge''; END IF;
 PERFORM public.ipd_bill_recalc((SELECT id FROM public.ipd_bills WHERE admission_id=_admission_id));
 IF (SELECT balance_due FROM public.ipd_bills WHERE admission_id=_admission_id)>0.009 THEN
 PERFORM public.ipd_require_permission((SELECT hospital_id FROM public.ipd_admissions WHERE id=_admission_id),''admin'');
 IF NULLIF(btrim(_payload->>''due_reason''),'''') IS NULL THEN RAISE EXCEPTION ''An administrator must approve discharge with due and record a reason''; END IF;
 UPDATE public.discharge_summaries SET due_approved_by=auth.uid(),due_reason=btrim(_payload->>''due_reason''),due_amount=(SELECT balance_due FROM public.ipd_bills WHERE admission_id=_admission_id),collection_status=''Pending collection'' WHERE admission_id=_admission_id;
 END IF;
 _payload:=_payload||jsonb_build_object(''total_bill'',(SELECT net_total FROM public.ipd_bills WHERE admission_id=_admission_id),''paid_amount'',(SELECT advance_total+paid_total FROM public.ipd_bills WHERE admission_id=_admission_id),''payment_status'',CASE WHEN (SELECT balance_due FROM public.ipd_bills WHERE admission_id=_admission_id)<=0.009 THEN ''Paid'' ELSE ''Partial'' END);
 IF jsonb_array_length(COALESCE(_payload->''discharge_medicines'',''[]''::jsonb))>0 THEN
 PERFORM public.create_ipd_medication_order(_admission_id,(SELECT jsonb_agg(jsonb_build_object(''medicine_id'',x->>''medicineId'',''medicine_name'',x->>''name'',''dosage'',x->>''dose'',''route'',''Oral'',''frequency'',x->>''frequency'',''duration'',x->>''duration'',''instructions'',COALESCE(x->>''instructions'','''')||'' · Discharge medicine'',''quantity'',x->''quantity'')) FROM jsonb_array_elements(_payload->''discharge_medicines'') x));
 END IF;
 END IF;';
 definition:=regexp_replace(definition,E'\nBEGIN',E'\nBEGIN\n'||prefix);
 definition:=replace(definition,'WHERE d.status <> ''Final'' OR _finalize = false','WHERE d.status <> ''Final''');
 definition:=replace(definition,'AND (id = _adm.bed_id OR admission_id = _admission_id);','AND admission_id = _admission_id;');
 EXECUTE definition;
END; $discharge_guard$;
CREATE OR REPLACE FUNCTION public.ipd_guard_ward_delete() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF EXISTS(SELECT 1 FROM public.ipd_admissions WHERE ward_id=OLD.id) OR EXISTS(SELECT 1 FROM public.bed_transfers WHERE from_ward_id=OLD.id OR to_ward_id=OLD.id) THEN RAISE EXCEPTION 'This ward has admission history and cannot be deleted'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER ipd_ward_history_guard BEFORE DELETE ON public.wards FOR EACH ROW EXECUTE FUNCTION public.ipd_guard_ward_delete();
CREATE OR REPLACE FUNCTION public.ipd_financial_history_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'IPD financial history cannot be deleted; use a recorded reversal or adjustment'; END; $$;
CREATE TRIGGER ipd_bill_history_guard BEFORE DELETE ON public.ipd_bills FOR EACH ROW EXECUTE FUNCTION public.ipd_financial_history_guard();
REVOKE ALL ON FUNCTION public.ipd_bill_log(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
DO $payment_modes$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.ipd_bill_add_payment(uuid,text,jsonb,boolean,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'''Cash'',''UPI'',''Card'',''Bank Transfer'',''Cheque''','''Cash'',''UPI'',''Card'',''Bank Transfer'',''Other'',''Cheque''');
 EXECUTE definition;
END; $payment_modes$;
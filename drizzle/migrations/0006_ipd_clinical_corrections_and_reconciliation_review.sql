ALTER TABLE public.doctor_visit_notes ADD COLUMN signed_at timestamptz,ADD COLUMN signed_by uuid,ADD COLUMN parent_note_id uuid REFERENCES public.doctor_visit_notes(id) ON DELETE RESTRICT,ADD COLUMN correction_reason text;
CREATE TABLE public.ipd_record_corrections(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),hospital_id uuid NOT NULL REFERENCES public.hospitals(id),admission_id uuid NOT NULL REFERENCES public.ipd_admissions(id) ON DELETE RESTRICT,record_type text NOT NULL CHECK(record_type IN ('admission','discharge','medication_administration','observation')),record_id uuid NOT NULL,reason text NOT NULL,original_record jsonb NOT NULL,proposed_correction jsonb NOT NULL,created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.ipd_record_corrections TO authenticated;
GRANT ALL ON public.ipd_record_corrections TO service_role;
ALTER TABLE public.ipd_record_corrections ENABLE ROW LEVEL SECURITY;
CREATE POLICY ipd_corrections_read ON public.ipd_record_corrections FOR SELECT TO authenticated USING(hospital_id=public.get_user_hospital_id(auth.uid()));
CREATE TABLE public.ipd_reconciliation_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),hospital_id uuid NOT NULL REFERENCES public.hospitals(id),admission_id uuid NOT NULL REFERENCES public.ipd_admissions(id) ON DELETE RESTRICT,reason text NOT NULL,decision text NOT NULL CHECK(decision IN ('Investigate','Isolate pending correction','Reviewed - no correction')),snapshot jsonb NOT NULL,reviewed_by uuid NOT NULL,reviewed_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.ipd_reconciliation_reviews TO authenticated;
GRANT ALL ON public.ipd_reconciliation_reviews TO service_role;
ALTER TABLE public.ipd_reconciliation_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY ipd_reconciliation_review_read ON public.ipd_reconciliation_reviews FOR SELECT TO authenticated USING(hospital_id=public.get_user_hospital_id(auth.uid()));
CREATE OR REPLACE FUNCTION public.sign_ipd_doctor_note(_note_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n public.doctor_visit_notes;
BEGIN
 SELECT * INTO n FROM public.doctor_visit_notes WHERE id=_note_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Doctor note not found'; END IF;
 PERFORM public.ipd_require_permission(n.hospital_id,'clinical');
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND hospital_id=n.hospital_id AND role='doctor') THEN RAISE EXCEPTION 'A hospital doctor must sign this note'; END IF;
 IF n.signed_at IS NOT NULL THEN RETURN jsonb_build_object('success',true,'already_signed',true); END IF;
 UPDATE public.doctor_visit_notes SET signed_at=now(),signed_by=auth.uid() WHERE id=n.id;
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(n.hospital_id,n.admission_id,'DOCTOR_NOTE_SIGNED',auth.uid(),jsonb_build_object('note_id',n.id));
 RETURN jsonb_build_object('success',true);
END; $$;
REVOKE ALL ON FUNCTION public.sign_ipd_doctor_note(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sign_ipd_doctor_note(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.correct_ipd_record(_admission_id uuid,_record_type text,_record_id uuid,_reason text,_correction jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.ipd_admissions;original jsonb;v uuid;
BEGIN
 SELECT * INTO a FROM public.ipd_admissions WHERE id=_admission_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Admission not found'; END IF;
 PERFORM public.ipd_require_permission(a.hospital_id,CASE WHEN _record_type='admission' THEN 'admin' WHEN _record_type IN ('medication_administration','observation') THEN 'nursing' ELSE 'clinical' END);
 IF NULLIF(btrim(_reason),'') IS NULL OR _correction IS NULL THEN RAISE EXCEPTION 'A reason and correction are required'; END IF;
 CASE _record_type
 WHEN 'admission' THEN IF _record_id=a.id THEN original:=to_jsonb(a); END IF;
 WHEN 'discharge' THEN SELECT to_jsonb(d) INTO original FROM public.discharge_summaries d WHERE id=_record_id AND admission_id=a.id;
 WHEN 'medication_administration' THEN SELECT to_jsonb(d) INTO original FROM public.ipd_medication_administrations d WHERE id=_record_id AND admission_id=a.id;
 WHEN 'observation' THEN SELECT to_jsonb(d) INTO original FROM public.ipd_observations d WHERE id=_record_id AND admission_id=a.id;
 ELSE RAISE EXCEPTION 'Invalid record type';
 END CASE;
 IF original IS NULL THEN RAISE EXCEPTION 'Record not found for this admission'; END IF;
 INSERT INTO public.ipd_record_corrections(hospital_id,admission_id,record_type,record_id,reason,original_record,proposed_correction,created_by) VALUES(a.hospital_id,a.id,_record_type,_record_id,btrim(_reason),original,_correction,auth.uid()) RETURNING id INTO v;
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(a.hospital_id,a.id,'RECORD_CORRECTION_APPENDED',auth.uid(),jsonb_build_object('correction_id',v,'record_type',_record_type,'reason',_reason));
 RETURN jsonb_build_object('success',true,'id',v);
END; $$;
REVOKE ALL ON FUNCTION public.correct_ipd_record(uuid,text,uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.correct_ipd_record(uuid,text,uuid,text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.get_ipd_reconciliation() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h uuid:=public.get_user_hospital_id(auth.uid());result jsonb;
BEGIN
 PERFORM public.ipd_require_permission(h,'admin');
 SELECT COALESCE(jsonb_agg(jsonb_build_object('admission',to_jsonb(a),'bed',to_jsonb(b),'bill',to_jsonb(bill),'duplicate_patient',a.status='Active' AND EXISTS(SELECT 1 FROM public.ipd_admissions d WHERE d.hospital_id=h AND d.patient_id=a.patient_id AND d.status='Active' AND d.id<>a.id),'duplicate_bed',a.status='Active' AND EXISTS(SELECT 1 FROM public.ipd_admissions d WHERE d.hospital_id=h AND d.bed_id=a.bed_id AND d.status='Active' AND d.id<>a.id),'bed_conflict',a.status='Active' AND (b.status IS DISTINCT FROM 'Occupied' OR b.admission_id IS DISTINCT FROM a.id),'missing_bill',bill.id IS NULL,'discharged_draft',a.status<>'Active' AND bill.finalized_at IS NULL,'outstanding',COALESCE(bill.balance_due,0))), '[]'::jsonb) INTO result
 FROM public.ipd_admissions a LEFT JOIN public.beds b ON b.id=a.bed_id LEFT JOIN public.ipd_bills bill ON bill.admission_id=a.id WHERE a.hospital_id=h AND (bill.id IS NULL OR (a.status='Active' AND (b.status IS DISTINCT FROM 'Occupied' OR b.admission_id IS DISTINCT FROM a.id OR EXISTS(SELECT 1 FROM public.ipd_admissions d WHERE d.hospital_id=h AND d.patient_id=a.patient_id AND d.status='Active' AND d.id<>a.id))) OR (a.status<>'Active' AND (bill.finalized_at IS NULL OR bill.balance_due>0)));
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.get_ipd_reconciliation() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_ipd_reconciliation() TO authenticated;
CREATE OR REPLACE FUNCTION public.review_ipd_reconciliation(_admission_id uuid,_decision text,_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.ipd_admissions;v uuid;
BEGIN
 SELECT * INTO a FROM public.ipd_admissions WHERE id=_admission_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Admission not found'; END IF;
 PERFORM public.ipd_require_permission(a.hospital_id,'admin');
 IF NULLIF(btrim(_reason),'') IS NULL OR _decision NOT IN ('Investigate','Isolate pending correction','Reviewed - no correction') THEN RAISE EXCEPTION 'Select a review decision and record a reason'; END IF;
 INSERT INTO public.ipd_reconciliation_reviews(hospital_id,admission_id,reason,decision,snapshot,reviewed_by) VALUES(a.hospital_id,a.id,btrim(_reason),_decision,jsonb_build_object('admission',to_jsonb(a),'bill',(SELECT to_jsonb(b) FROM public.ipd_bills b WHERE b.admission_id=a.id),'bed',(SELECT to_jsonb(b) FROM public.beds b WHERE b.id=a.bed_id)),auth.uid()) RETURNING id INTO v;
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(a.hospital_id,a.id,'RECONCILIATION_REVIEWED',auth.uid(),jsonb_build_object('review_id',v,'decision',_decision,'reason',_reason));
 RETURN jsonb_build_object('success',true,'id',v);
END; $$;
REVOKE ALL ON FUNCTION public.review_ipd_reconciliation(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_ipd_reconciliation(uuid,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.cancel_ipd_admission(_admission_id uuid,_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.ipd_admissions;b public.ipd_bills;
BEGIN
 SELECT * INTO a FROM public.ipd_admissions WHERE id=_admission_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Admission not found'; END IF;
 PERFORM public.ipd_require_permission(a.hospital_id,'admin');
 IF a.status='Cancelled' THEN RETURN jsonb_build_object('success',true,'already_cancelled',true); END IF;
 IF a.status<>'Active' OR NULLIF(btrim(_reason),'') IS NULL THEN RAISE EXCEPTION 'An active admission and cancellation reason are required'; END IF;
 SELECT * INTO b FROM public.ipd_bills WHERE admission_id=a.id FOR UPDATE;
 IF b.finalized_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.ipd_bill_payments WHERE bill_id=b.id) OR EXISTS(SELECT 1 FROM public.ipd_bill_items WHERE bill_id=b.id AND cancelled_at IS NULL) OR EXISTS(SELECT 1 FROM public.doctor_visit_notes WHERE admission_id=a.id) OR EXISTS(SELECT 1 FROM public.nurse_notes WHERE admission_id=a.id) OR EXISTS(SELECT 1 FROM public.prescription_orders WHERE admission_id=a.id) OR EXISTS(SELECT 1 FROM public.lab_orders WHERE ipd_admission_id=a.id) OR EXISTS(SELECT 1 FROM public.surgical_cases WHERE admission_id=a.id) OR EXISTS(SELECT 1 FROM public.ipd_observations WHERE admission_id=a.id) THEN RAISE EXCEPTION 'This admission has clinical or financial history; record an authorized correction instead of cancellation'; END IF;
 IF EXISTS(SELECT 1 FROM public.ipd_admissions d WHERE d.bed_id=a.bed_id AND d.status='Active' AND d.id<>a.id) THEN RAISE EXCEPTION 'Shared bed conflict requires reviewed reconciliation'; END IF;
 UPDATE public.ipd_admissions SET status='Cancelled' WHERE id=a.id;
 UPDATE public.beds SET status='Available',patient_id=NULL,admission_id=NULL WHERE admission_id=a.id;
 IF b.id IS NOT NULL THEN UPDATE public.ipd_bills SET status='CANCELLED',cancelled_at=now(),cancel_reason=btrim(_reason) WHERE id=b.id; PERFORM public.ipd_bill_log(b.id,a.hospital_id,'ADMISSION_CANCELLED',jsonb_build_object('reason',_reason)); END IF;
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(a.hospital_id,a.id,'ADMISSION_CANCELLED',auth.uid(),jsonb_build_object('reason',_reason));
 RETURN jsonb_build_object('success',true);
END; $$;
REVOKE ALL ON FUNCTION public.cancel_ipd_admission(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cancel_ipd_admission(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.ipd_clinical_insert_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(NEW.hospital_id,NEW.admission_id,CASE WHEN TG_TABLE_NAME='doctor_visit_notes' THEN 'DOCTOR_NOTE_CREATED' ELSE 'NURSING_NOTE_CREATED' END,auth.uid(),jsonb_build_object('record_id',NEW.id)); RETURN NEW; END; $$;
CREATE TRIGGER ipd_doctor_note_audit AFTER INSERT ON public.doctor_visit_notes FOR EACH ROW EXECUTE FUNCTION public.ipd_clinical_insert_audit();
CREATE TRIGGER ipd_nurse_note_audit AFTER INSERT ON public.nurse_notes FOR EACH ROW EXECUTE FUNCTION public.ipd_clinical_insert_audit();
CREATE OR REPLACE FUNCTION public.ipd_validate_doctor_correction() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NEW.parent_note_id IS NOT NULL AND (NULLIF(btrim(NEW.correction_reason),'') IS NULL OR NOT EXISTS(SELECT 1 FROM public.doctor_visit_notes WHERE id=NEW.parent_note_id AND admission_id=NEW.admission_id AND hospital_id=NEW.hospital_id)) THEN RAISE EXCEPTION 'A correction must reference a note from this admission and include a reason'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER ipd_doctor_correction_guard BEFORE INSERT ON public.doctor_visit_notes FOR EACH ROW EXECUTE FUNCTION public.ipd_validate_doctor_correction();
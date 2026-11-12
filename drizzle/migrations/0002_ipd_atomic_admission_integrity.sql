CREATE TABLE public.ipd_operation_counters(hospital_id uuid NOT NULL REFERENCES public.hospitals(id),counter_key text NOT NULL,value bigint NOT NULL DEFAULT 0,PRIMARY KEY(hospital_id,counter_key));
GRANT SELECT ON public.ipd_operation_counters TO authenticated;
GRANT ALL ON public.ipd_operation_counters TO service_role;
ALTER TABLE public.ipd_operation_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY ipd_counter_read ON public.ipd_operation_counters FOR SELECT TO authenticated USING(hospital_id=public.get_user_hospital_id(auth.uid()));
CREATE TABLE public.ipd_admission_audit(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),hospital_id uuid NOT NULL REFERENCES public.hospitals(id),admission_id uuid NOT NULL REFERENCES public.ipd_admissions(id) ON DELETE RESTRICT,action text NOT NULL,actor_id uuid,created_at timestamptz NOT NULL DEFAULT now(),details jsonb NOT NULL DEFAULT '{}'::jsonb);
GRANT SELECT ON public.ipd_admission_audit TO authenticated;
GRANT ALL ON public.ipd_admission_audit TO service_role;
ALTER TABLE public.ipd_admission_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY ipd_admission_audit_read ON public.ipd_admission_audit FOR SELECT TO authenticated USING(hospital_id=public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(),'super_admin'));
ALTER TABLE public.ipd_admissions ADD COLUMN admission_number text,ADD COLUMN admission_type text DEFAULT 'Planned',ADD COLUMN admission_request_id uuid;
CREATE UNIQUE INDEX ipd_admission_number_unique ON public.ipd_admissions(hospital_id,admission_number) WHERE admission_number IS NOT NULL;
CREATE UNIQUE INDEX ipd_admission_request_unique ON public.ipd_admissions(hospital_id,admission_request_id) WHERE admission_request_id IS NOT NULL;
CREATE INDEX ipd_active_patient_lookup ON public.ipd_admissions(hospital_id,patient_id) WHERE status='Active';
CREATE INDEX ipd_active_bed_lookup ON public.ipd_admissions(bed_id) WHERE status='Active';
ALTER TABLE public.ipd_admissions ADD CONSTRAINT ipd_admission_status_valid CHECK(status IN ('Active','Discharged','LAMA','Expired','Cancelled')) NOT VALID;
ALTER TABLE public.beds ADD CONSTRAINT ipd_bed_status_valid CHECK(status IN ('Available','Occupied','Under Maintenance')) NOT VALID;
COMMENT ON INDEX public.ipd_active_patient_lookup IS 'Nonunique pending human reconciliation of historical duplicates; admission trigger serializes and rejects all new active duplicates.';
CREATE OR REPLACE FUNCTION public.ipd_require_permission(_hospital_id uuid,_operation text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to continue' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND (r.role='super_admin' OR (r.hospital_id=_hospital_id AND (r.role='hospital_admin' OR _operation='read' OR (_operation='admit' AND r.role='receptionist') OR (_operation='clinical' AND r.role='doctor') OR (_operation='nursing' AND r.role IN ('doctor','nurse')) OR (_operation='billing' AND r.role='receptionist') OR (_operation IN ('billing','sensitive_billing') AND r.role='staff' AND EXISTS(SELECT 1 FROM public.user_module_permissions m WHERE m.user_id=r.user_id AND m.hospital_id=_hospital_id AND m.module_id='accounts')))))) THEN RAISE EXCEPTION 'You are not authorized for this IPD operation' USING ERRCODE='42501'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.ipd_require_permission(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ipd_require_permission(uuid,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.validate_ipd_admission_integrity() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE b public.beds;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Admission history cannot be deleted; use an authorized correction'; END IF;
 IF TG_OP='UPDATE' AND (NEW.hospital_id IS DISTINCT FROM OLD.hospital_id OR NEW.patient_id IS DISTINCT FROM OLD.patient_id OR NEW.admission_number IS DISTINCT FROM OLD.admission_number) THEN RAISE EXCEPTION 'Admission identity cannot be overwritten'; END IF;
 IF current_user IN ('authenticated','anon') THEN RAISE EXCEPTION 'Use the authorized IPD admission workflow' USING ERRCODE='42501'; END IF;
 IF NEW.status='Active' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status OR OLD.bed_id IS DISTINCT FROM NEW.bed_id) THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.hospital_id::text,812));
  IF NOT EXISTS(SELECT 1 FROM public.patients WHERE id=NEW.patient_id AND hospital_id=NEW.hospital_id) THEN RAISE EXCEPTION 'Select a patient belonging to this hospital'; END IF;
  IF EXISTS(SELECT 1 FROM public.ipd_admissions a WHERE a.hospital_id=NEW.hospital_id AND a.patient_id=NEW.patient_id AND a.status='Active' AND a.id<>NEW.id) THEN RAISE EXCEPTION 'Patient already has an active admission'; END IF;
  IF NEW.bed_id IS NULL THEN RAISE EXCEPTION 'An available bed is required'; END IF;
  IF EXISTS(SELECT 1 FROM public.ipd_admissions a WHERE a.bed_id=NEW.bed_id AND a.status='Active' AND a.id<>NEW.id) THEN RAISE EXCEPTION 'This bed already has an active admission'; END IF;
  SELECT * INTO b FROM public.beds WHERE id=NEW.bed_id AND hospital_id=NEW.hospital_id;
  IF NOT FOUND OR b.ward_id IS DISTINCT FROM NEW.ward_id THEN RAISE EXCEPTION 'Selected ward and bed do not belong to this hospital'; END IF;
  IF b.status='Under Maintenance' OR (b.status='Occupied' AND b.admission_id IS DISTINCT FROM NEW.id) THEN RAISE EXCEPTION 'This bed is unavailable'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER ipd_admission_integrity BEFORE INSERT OR UPDATE OR DELETE ON public.ipd_admissions FOR EACH ROW EXECUTE FUNCTION public.validate_ipd_admission_integrity();
CREATE OR REPLACE FUNCTION public.ipd_admission_record_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(NEW.hospital_id,NEW.id,CASE WHEN TG_OP='INSERT' THEN 'ADMISSION_CREATED' ELSE 'ADMISSION_CHANGED' END,auth.uid(),jsonb_build_object('status',NEW.status,'bed_id',NEW.bed_id,'previous_status',CASE WHEN TG_OP='UPDATE' THEN OLD.status END,'previous_bed_id',CASE WHEN TG_OP='UPDATE' THEN OLD.bed_id END));
 RETURN NEW;
END; $$;
CREATE TRIGGER ipd_admission_audit AFTER INSERT OR UPDATE ON public.ipd_admissions FOR EACH ROW EXECUTE FUNCTION public.ipd_admission_record_audit();
CREATE OR REPLACE FUNCTION public.ipd_bill_get_or_create(_admission_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h uuid;b public.ipd_bills;n bigint;
BEGIN
 SELECT hospital_id INTO h FROM public.ipd_admissions WHERE id=_admission_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Admission not found'; END IF;
 PERFORM public.ipd_require_permission(h,'read');
 PERFORM pg_advisory_xact_lock(hashtextextended(h::text,813));
 SELECT * INTO b FROM public.ipd_bills WHERE admission_id=_admission_id;
 IF NOT FOUND THEN
  INSERT INTO public.ipd_operation_counters(hospital_id,counter_key,value) VALUES(h,'bill',1) ON CONFLICT(hospital_id,counter_key) DO UPDATE SET value=ipd_operation_counters.value+1 RETURNING value INTO n;
  INSERT INTO public.ipd_bills(hospital_id,admission_id,bill_no,created_by,created_by_name) VALUES(h,_admission_id,'IPB-'||to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYYMM')||'-N'||lpad(n::text,8,'0'),auth.uid(),public.ipd_actor_name()) RETURNING * INTO b;
  PERFORM public.ipd_bill_log(b.id,h,'BILL_CREATED',jsonb_build_object('admission_id',_admission_id));
 END IF;
 RETURN jsonb_build_object('success',true,'bill_id',b.id);
END; $$;
CREATE OR REPLACE FUNCTION public.admit_ipd_patient(_payload jsonb,_request_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h uuid:=public.get_user_hospital_id(auth.uid());b public.beds;w public.wards;p public.patients;a public.ipd_admissions;n bigint;bill jsonb;
BEGIN
 PERFORM public.ipd_require_permission(h,'admit');
 IF h IS NULL THEN RAISE EXCEPTION 'Select a hospital before admitting a patient'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(h::text,812));
 IF _request_id IS NOT NULL THEN
  SELECT * INTO a FROM public.ipd_admissions WHERE hospital_id=h AND admission_request_id=_request_id;
  IF FOUND THEN
   IF a.patient_id IS DISTINCT FROM NULLIF(_payload->>'patient_id','')::uuid OR a.bed_id IS DISTINCT FROM NULLIF(_payload->>'bed_id','')::uuid THEN RAISE EXCEPTION 'Admission retry details do not match the original request'; END IF;
   RETURN jsonb_build_object('success',true,'admission',to_jsonb(a),'already_created',true);
  END IF;
 END IF;
 SELECT * INTO p FROM public.patients WHERE id=NULLIF(_payload->>'patient_id','')::uuid AND hospital_id=h FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Select a patient belonging to this hospital'; END IF;
 IF EXISTS(SELECT 1 FROM public.ipd_admissions WHERE hospital_id=h AND patient_id=p.id AND status='Active') THEN RAISE EXCEPTION 'Patient already has an active admission'; END IF;
 SELECT * INTO b FROM public.beds WHERE id=NULLIF(_payload->>'bed_id','')::uuid AND hospital_id=h FOR UPDATE;
 IF NOT FOUND OR b.status<>'Available' OR b.admission_id IS NOT NULL OR b.patient_id IS NOT NULL THEN RAISE EXCEPTION 'This bed is no longer available'; END IF;
 SELECT * INTO w FROM public.wards WHERE id=b.ward_id AND hospital_id=h;
 IF NOT FOUND THEN RAISE EXCEPTION 'Selected ward is unavailable'; END IF;
 IF NULLIF(btrim(_payload->>'admitting_doctor'),'') IS NULL THEN RAISE EXCEPTION 'Select the admitting doctor'; END IF;
 INSERT INTO public.ipd_operation_counters(hospital_id,counter_key,value) VALUES(h,'admission',1) ON CONFLICT(hospital_id,counter_key) DO UPDATE SET value=ipd_operation_counters.value+1 RETURNING value INTO n;
 INSERT INTO public.ipd_admissions(hospital_id,patient_id,patient_name,registration_number,age,gender,contact_number,emergency_contact,blood_group,admitting_doctor,department,diagnosis,referred_by,insurance_info,ward_id,ward_name,bed_id,bed_number,status,admission_number,admission_request_id,admission_type)
 VALUES(h,p.id,p.name,p.registration_number,p.age,p.gender,p.mobile,p.emergency_contact,p.blood_group,btrim(_payload->>'admitting_doctor'),COALESCE(_payload->>'department',''),COALESCE(_payload->>'diagnosis',''),COALESCE(_payload->>'referred_by',''),COALESCE(_payload->>'insurance_info',''),w.id,w.name,b.id,b.bed_number,'Active','IPD-'||to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY')||'-'||lpad(n::text,8,'0'),_request_id,CASE WHEN _payload->>'admission_type'='Emergency' THEN 'Emergency' ELSE 'Planned' END) RETURNING * INTO a;
 UPDATE public.beds SET status='Occupied',patient_id=p.id,admission_id=a.id WHERE id=b.id;
 bill:=public.ipd_bill_get_or_create(a.id);
 IF COALESCE((bill->>'success')::boolean,false)=false THEN RAISE EXCEPTION 'Admission bill could not be created'; END IF;
 RETURN jsonb_build_object('success',true,'admission',to_jsonb(a),'bill_id',bill->>'bill_id');
END; $$;
REVOKE ALL ON FUNCTION public.admit_ipd_patient(jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admit_ipd_patient(jsonb,uuid) TO authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.ipd_admissions FROM authenticated;
CREATE OR REPLACE FUNCTION public.ipd_guard_bed_write() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF EXISTS(SELECT 1 FROM public.ipd_admissions WHERE bed_id=OLD.id) OR EXISTS(SELECT 1 FROM public.bed_transfers WHERE from_bed_id=OLD.id OR to_bed_id=OLD.id) THEN RAISE EXCEPTION 'This bed has admission history and cannot be deleted'; END IF;
  RETURN OLD;
 END IF;
 IF NEW.status NOT IN ('Available','Occupied','Under Maintenance') THEN RAISE EXCEPTION 'Invalid bed status'; END IF;
 IF TG_OP='UPDATE' AND (NEW.hospital_id IS DISTINCT FROM OLD.hospital_id OR NEW.ward_id IS DISTINCT FROM OLD.ward_id) THEN RAISE EXCEPTION 'Bed ownership cannot be changed'; END IF;
 IF current_user IN ('authenticated','anon') AND TG_OP='UPDATE' THEN RAISE EXCEPTION 'Use the authorized bed workflow' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER ipd_bed_integrity BEFORE INSERT OR UPDATE OR DELETE ON public.beds FOR EACH ROW EXECUTE FUNCTION public.ipd_guard_bed_write();
CREATE OR REPLACE FUNCTION public.set_ipd_bed_maintenance(_bed_id uuid,_maintenance boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.beds;
BEGIN
 SELECT * INTO b FROM public.beds WHERE id=_bed_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bed not found'; END IF;
 PERFORM public.ipd_require_permission(b.hospital_id,'admin');
 IF b.status='Occupied' OR b.admission_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.ipd_admissions WHERE bed_id=b.id AND status='Active') THEN RAISE EXCEPTION 'An occupied bed cannot be put under maintenance'; END IF;
 UPDATE public.beds SET status=CASE WHEN _maintenance THEN 'Under Maintenance' ELSE 'Available' END WHERE id=b.id;
 RETURN jsonb_build_object('success',true);
END; $$;
REVOKE ALL ON FUNCTION public.set_ipd_bed_maintenance(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_ipd_bed_maintenance(uuid,boolean) TO authenticated;
REVOKE UPDATE ON public.beds FROM authenticated;
CREATE POLICY ipd_bed_admin_insert ON public.beds AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.has_role(auth.uid(),'hospital_admin') OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY ipd_bed_admin_delete ON public.beds AS RESTRICTIVE FOR DELETE TO authenticated USING(public.has_role(auth.uid(),'hospital_admin') OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY ipd_ward_admin_insert ON public.wards AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.has_role(auth.uid(),'hospital_admin') OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY ipd_ward_admin_update ON public.wards AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.has_role(auth.uid(),'hospital_admin') OR public.has_role(auth.uid(),'super_admin')) WITH CHECK(public.has_role(auth.uid(),'hospital_admin') OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY ipd_ward_admin_delete ON public.wards AS RESTRICTIVE FOR DELETE TO authenticated USING(public.has_role(auth.uid(),'hospital_admin') OR public.has_role(auth.uid(),'super_admin'));
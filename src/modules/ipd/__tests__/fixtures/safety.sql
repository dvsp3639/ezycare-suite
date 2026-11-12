CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.user',true),'')::uuid$$;
CREATE TABLE public.beds("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"ward_id" uuid NOT NULL,"bed_number" text NOT NULL,"status" text DEFAULT 'Available'::text NOT NULL,"patient_id" uuid,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"admission_id" uuid);
CREATE TABLE public.hospitals("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"name" text NOT NULL,"address" text,"city" text,"state" text,"phone" text,"email" text,"license_number" text,"is_active" boolean DEFAULT true NOT NULL,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"updated_at" timestamp with time zone DEFAULT now() NOT NULL,"ai_enabled" boolean DEFAULT true NOT NULL,"gstin" text,"website" text,"logo_url" text,"tagline" text,"pincode" text,"country" text DEFAULT 'India'::text,"timezone" text DEFAULT 'Asia/Kolkata'::text,"currency" text DEFAULT 'INR'::text,"registration_prefix" text,"followup_enabled" boolean DEFAULT true NOT NULL);
CREATE TABLE public.ipd_admission_audit("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"admission_id" uuid NOT NULL,"action" text NOT NULL,"actor_id" uuid,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"details" jsonb DEFAULT '{}'::jsonb NOT NULL);
CREATE TABLE public.ipd_admissions("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"patient_id" uuid,"patient_name" text NOT NULL,"registration_number" text NOT NULL,"age" integer,"gender" text DEFAULT ''::text,"contact_number" text DEFAULT ''::text,"referred_by" text DEFAULT ''::text,"admitting_doctor" text NOT NULL,"department" text DEFAULT ''::text,"diagnosis" text DEFAULT ''::text,"ward_id" uuid,"ward_name" text DEFAULT ''::text,"bed_id" uuid,"bed_number" text DEFAULT ''::text,"admission_date" timestamp with time zone DEFAULT now() NOT NULL,"discharge_date" timestamp with time zone,"status" text DEFAULT 'Active'::text NOT NULL,"emergency_contact" text DEFAULT ''::text,"insurance_info" text DEFAULT ''::text,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"updated_at" timestamp with time zone DEFAULT now() NOT NULL,"appointment_id" uuid,"blood_group" text,"admission_number" text,"admission_type" text DEFAULT 'Planned'::text,"admission_request_id" uuid);
CREATE TABLE public.ipd_bill_audit("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"bill_id" uuid NOT NULL,"hospital_id" uuid NOT NULL,"action" text NOT NULL,"details" jsonb DEFAULT '{}'::jsonb NOT NULL,"actor_id" uuid,"actor_name" text,"created_at" timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.ipd_bill_items("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"bill_id" uuid NOT NULL,"hospital_id" uuid NOT NULL,"category" text NOT NULL,"description" text NOT NULL,"source_module" text DEFAULT 'Billing'::text NOT NULL,"source_ref_table" text,"source_ref_id" text,"quantity" numeric DEFAULT 1 NOT NULL,"unit_price" numeric DEFAULT 0 NOT NULL,"discount" numeric DEFAULT 0 NOT NULL,"tax_rate" numeric DEFAULT 0 NOT NULL,"tax_amount" numeric DEFAULT 0 NOT NULL,"total" numeric DEFAULT 0 NOT NULL,"is_custom" boolean DEFAULT false NOT NULL,"note" text,"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,"cancelled_at" timestamp with time zone,"cancel_reason" text,"created_by" uuid,"created_by_name" text,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"admission_id" uuid NOT NULL,"patient_id" uuid,"billing_master_id" uuid,"item_code" text,"cancelled_by" uuid,"cancelled_by_name" text);
CREATE TABLE public.ipd_bill_payments("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"bill_id" uuid NOT NULL,"hospital_id" uuid NOT NULL,"kind" text DEFAULT 'payment'::text NOT NULL,"amount" numeric NOT NULL,"payment_mode" text NOT NULL,"reference_no" text,"notes" text,"paid_at" timestamp with time zone DEFAULT now() NOT NULL,"received_by" uuid,"received_by_name" text,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"allocation_category" text,"source_module" text,"source_ref_table" text,"source_ref_id" text,"idempotency_key" uuid,"split_index" integer,"request_payload" jsonb);
CREATE TABLE public.ipd_bills("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"admission_id" uuid NOT NULL,"bill_no" text,"status" text DEFAULT 'DRAFT'::text NOT NULL,"gross_total" numeric DEFAULT 0 NOT NULL,"discount_type" text,"discount_value" numeric DEFAULT 0 NOT NULL,"discount_amount" numeric DEFAULT 0 NOT NULL,"discount_reason" text,"discount_by" uuid,"discount_by_name" text,"discount_approved_by" text,"discount_at" timestamp with time zone,"tax_rate" numeric DEFAULT 0 NOT NULL,"tax_amount" numeric DEFAULT 0 NOT NULL,"net_total" numeric DEFAULT 0 NOT NULL,"advance_total" numeric DEFAULT 0 NOT NULL,"paid_total" numeric DEFAULT 0 NOT NULL,"balance_due" numeric DEFAULT 0 NOT NULL,"refund_due" numeric DEFAULT 0 NOT NULL,"notes" text,"finalized_at" timestamp with time zone,"finalized_by" uuid,"finalized_by_name" text,"cancelled_at" timestamp with time zone,"cancel_reason" text,"created_by" uuid,"created_by_name" text,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"updated_at" timestamp with time zone DEFAULT now() NOT NULL,"last_synced_at" timestamp with time zone);
CREATE TABLE public.ipd_medication_administrations("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"admission_id" uuid NOT NULL,"patient_id" uuid NOT NULL,"order_item_id" uuid NOT NULL,"scheduled_at" timestamp with time zone NOT NULL,"status" text NOT NULL,"reason" text,"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,"recorded_by" uuid NOT NULL,"request_id" uuid NOT NULL);
CREATE TABLE public.ipd_observations("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"admission_id" uuid NOT NULL,"patient_id" uuid NOT NULL,"bp" text,"pulse" numeric,"temperature" numeric,"respiratory_rate" numeric,"spo2" numeric,"weight" numeric,"height" numeric,"blood_glucose" numeric,"notes" text,"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,"recorded_by" uuid NOT NULL,"request_id" uuid NOT NULL);
CREATE TABLE public.ipd_operation_counters("hospital_id" uuid NOT NULL,"counter_key" text NOT NULL,"value" bigint DEFAULT 0 NOT NULL);
CREATE TABLE public.patients("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"registration_number" text NOT NULL,"name" text NOT NULL,"mobile" text NOT NULL,"dob" date,"gender" text DEFAULT 'Male'::text NOT NULL,"emergency_contact" text DEFAULT ''::text,"blood_group" text DEFAULT ''::text,"address" text DEFAULT ''::text,"chronic_conditions" text DEFAULT ''::text,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"updated_at" timestamp with time zone DEFAULT now() NOT NULL,"reminder_consent" boolean DEFAULT true NOT NULL,"age" integer);
CREATE TABLE public.prescription_order_items("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"order_id" uuid NOT NULL,"medicine_id" uuid,"medicine_name" text NOT NULL,"dosage" text DEFAULT ''::text,"frequency" text DEFAULT ''::text,"duration" text DEFAULT ''::text,"instructions" text DEFAULT ''::text,"quantity" numeric DEFAULT 1 NOT NULL,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"status" text DEFAULT 'Pending'::text NOT NULL,"cancel_reason" text,"cancelled_at" timestamp with time zone,"cancelled_by" uuid,"cancelled_by_name" text,"route" text DEFAULT ''::text,"quantity_dispensed" numeric DEFAULT 0 NOT NULL);
CREATE TABLE public.prescription_orders("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"appointment_id" uuid,"patient_id" uuid,"patient_name" text DEFAULT ''::text NOT NULL,"registration_number" text DEFAULT ''::text NOT NULL,"mobile" text DEFAULT ''::text,"doctor_name" text DEFAULT ''::text NOT NULL,"diagnosis" text DEFAULT ''::text,"status" text DEFAULT 'Pending'::text NOT NULL,"prescribed_at" timestamp with time zone DEFAULT now() NOT NULL,"dispensed_at" timestamp with time zone,"completed_at" timestamp with time zone,"pharmacy_order_id" uuid,"created_at" timestamp with time zone DEFAULT now() NOT NULL,"updated_at" timestamp with time zone DEFAULT now() NOT NULL,"daycare_session_id" uuid,"source" text DEFAULT 'OPD'::text NOT NULL,"admission_id" uuid,"ward_bed" text DEFAULT ''::text,"ordered_by" uuid,"ordered_by_name" text DEFAULT ''::text,"accepted_at" timestamp with time zone,"accepted_by" uuid,"dispensed_by" uuid,"dispensed_by_name" text DEFAULT ''::text,"cancel_reason" text DEFAULT ''::text,"cancelled_at" timestamp with time zone,"cancelled_by" uuid,"cancelled_by_name" text DEFAULT ''::text);
CREATE TABLE public.user_module_permissions("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"user_id" uuid NOT NULL,"hospital_id" uuid NOT NULL,"module_id" text NOT NULL,"created_at" timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.user_roles("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"user_id" uuid NOT NULL,"role" text NOT NULL,"hospital_id" uuid);
CREATE TABLE public.wards("id" uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,"hospital_id" uuid NOT NULL,"name" text NOT NULL,"type" text DEFAULT 'General'::text NOT NULL,"floor" text DEFAULT ''::text,"total_beds" integer DEFAULT 0,"charge_per_day" numeric DEFAULT 0,"created_at" timestamp with time zone DEFAULT now() NOT NULL);
ALTER TABLE ipd_operation_counters ADD PRIMARY KEY(hospital_id,counter_key); ALTER TABLE ipd_bills ADD UNIQUE(admission_id); CREATE UNIQUE INDEX retry ON ipd_bill_payments(bill_id,idempotency_key,split_index) WHERE idempotency_key IS NOT NULL; ALTER TABLE ipd_medication_administrations ADD UNIQUE(order_item_id,scheduled_at);
CREATE FUNCTION public.get_user_hospital_id(uuid) RETURNS uuid LANGUAGE sql AS $$SELECT hospital_id FROM user_roles WHERE user_id=$1 LIMIT 1$$; CREATE FUNCTION public.ipd_actor_name() RETURNS text LANGUAGE sql AS $$SELECT 'Synthetic QA'::text$$; CREATE FUNCTION public.ipd_bill_log(uuid,uuid,text,jsonb) RETURNS void LANGUAGE sql AS $$INSERT INTO ipd_bill_audit(bill_id,hospital_id,action,details,actor_id,actor_name) VALUES($1,$2,$3,$4,auth.uid(),'Synthetic QA')$$;
CREATE OR REPLACE FUNCTION public.admit_ipd_patient(_payload jsonb, _request_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END; $function$;

CREATE OR REPLACE FUNCTION public.ipd_admission_record_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 INSERT INTO public.ipd_admission_audit(hospital_id,admission_id,action,actor_id,details) VALUES(NEW.hospital_id,NEW.id,CASE WHEN TG_OP='INSERT' THEN 'ADMISSION_CREATED' ELSE 'ADMISSION_CHANGED' END,auth.uid(),jsonb_build_object('status',NEW.status,'bed_id',NEW.bed_id,'previous_status',CASE WHEN TG_OP='UPDATE' THEN OLD.status END,'previous_bed_id',CASE WHEN TG_OP='UPDATE' THEN OLD.bed_id END));
 RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.ipd_bill_add_custom_item(_bill_id uuid, _category text, _description text, _quantity numeric, _unit_price numeric, _note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.ipd_bills;a public.ipd_admissions;v uuid;amount numeric;
BEGIN
 SELECT * INTO b FROM public.ipd_bills WHERE id=_bill_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Select the current admission bill before adding a charge'; END IF;
 PERFORM public.ipd_require_permission(b.hospital_id,'billing');
 SELECT * INTO a FROM public.ipd_admissions WHERE id=b.admission_id;
 IF NOT FOUND OR a.status<>'Active' OR b.finalized_at IS NOT NULL OR b.status='CANCELLED' THEN RAISE EXCEPTION 'Normal charges require an active admission and unlocked bill; use an authorized adjustment'; END IF;
 IF NULLIF(btrim(_description),'') IS NULL OR _quantity IS NULL OR _quantity<=0 OR _unit_price IS NULL OR _unit_price<0 OR _quantity::text IN ('NaN','Infinity','-Infinity') OR _unit_price::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Enter a charge name, positive quantity and valid unit price'; END IF;
 amount:=round(_quantity*_unit_price,2);
 INSERT INTO public.ipd_bill_items(bill_id,hospital_id,admission_id,patient_id,category,description,source_module,quantity,unit_price,total,is_custom,note,created_by,created_by_name)
 VALUES(b.id,b.hospital_id,b.admission_id,a.patient_id,COALESCE(NULLIF(btrim(_category),''),'Other Charges'),btrim(_description),'Billing',_quantity,_unit_price,amount,true,_note,auth.uid(),public.ipd_actor_name()) RETURNING id INTO v;
 PERFORM public.ipd_bill_log(b.id,b.hospital_id,'CUSTOM_CHARGE_ADDED',jsonb_build_object('item_id',v,'total',amount,'note',_note));
 PERFORM public.ipd_bill_recalc(b.id);
 RETURN jsonb_build_object('success',true,'item_id',v);
END; $function$;

CREATE OR REPLACE FUNCTION public.ipd_bill_add_payment(_bill_id uuid, _kind text, _splits jsonb, _allow_excess boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN RAISE EXCEPTION 'Refresh this screen before collecting payment; safe retry protection is required'; END; $function$;

CREATE OR REPLACE FUNCTION public.ipd_bill_add_payment(_bill_id uuid, _kind text, _splits jsonb, _allow_excess boolean, _idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.ipd_bills;sp jsonb;n numeric;total numeric:=0;i integer:=0;previous jsonb;request jsonb;
BEGIN
 SELECT * INTO b FROM public.ipd_bills WHERE id=_bill_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bill not found'; END IF;
 PERFORM public.ipd_require_permission(b.hospital_id,'billing');
 IF b.status='CANCELLED' THEN RAISE EXCEPTION 'Bill is cancelled'; END IF;
 IF _idempotency_key IS NULL THEN RAISE EXCEPTION 'A payment retry key is required'; END IF;
 IF _kind NOT IN ('payment','advance') THEN RAISE EXCEPTION 'Invalid payment kind'; END IF;
 request:=jsonb_build_object('kind',_kind,'splits',_splits,'allow_excess',COALESCE(_allow_excess,false));
 SELECT request_payload INTO previous FROM public.ipd_bill_payments WHERE bill_id=b.id AND idempotency_key=_idempotency_key LIMIT 1;
 IF FOUND THEN
  IF previous IS DISTINCT FROM request THEN RAISE EXCEPTION 'Payment retry details differ from the recorded payment'; END IF;
  RETURN public.ipd_bill_recalc(b.id)||jsonb_build_object('already_recorded',true);
 END IF;
 IF jsonb_typeof(_splits) IS DISTINCT FROM 'array' OR jsonb_array_length(_splits)=0 THEN RAISE EXCEPTION 'Enter at least one payment amount'; END IF;
 FOR sp IN SELECT * FROM jsonb_array_elements(_splits) LOOP
  n:=round((sp->>'amount')::numeric,2);
  IF n IS NULL OR n<=0 OR n::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Each payment amount must be positive'; END IF;
  IF sp->>'mode' IS NULL OR sp->>'mode' NOT IN ('Cash','UPI','Card','Bank Transfer','Other','Cheque') THEN RAISE EXCEPTION 'Invalid payment mode'; END IF;
  IF sp->>'mode'<>'Cash' AND NULLIF(btrim(sp->>'reference_no'),'') IS NULL THEN RAISE EXCEPTION 'A transaction reference is required for non-cash payments'; END IF;
  IF NULLIF(btrim(sp->>'reference_no'),'') IS NOT NULL AND EXISTS(SELECT 1 FROM public.ipd_bill_payments WHERE bill_id=b.id AND reference_no=btrim(sp->>'reference_no')) THEN RAISE EXCEPTION 'This payment reference has already been recorded'; END IF;
  total:=total+n;
 END LOOP;
 PERFORM public.ipd_bill_recalc(b.id);
 SELECT * INTO b FROM public.ipd_bills WHERE id=_bill_id;
 IF _kind='payment' AND NOT COALESCE(_allow_excess,false) AND total>b.balance_due+0.009 THEN RAISE EXCEPTION 'Payment exceeds the outstanding balance'; END IF;
 FOR sp IN SELECT * FROM jsonb_array_elements(_splits) LOOP
  INSERT INTO public.ipd_bill_payments(bill_id,hospital_id,kind,amount,payment_mode,reference_no,notes,received_by,received_by_name,allocation_category,idempotency_key,split_index,request_payload)
  VALUES(b.id,b.hospital_id,_kind,round((sp->>'amount')::numeric,2),sp->>'mode',NULLIF(btrim(sp->>'reference_no'),''),NULLIF(sp->>'notes',''),auth.uid(),public.ipd_actor_name(),NULLIF(btrim(sp->>'category'),''),_idempotency_key,i,request);
  i:=i+1;
 END LOOP;
 PERFORM public.ipd_bill_log(b.id,b.hospital_id,CASE WHEN _kind='advance' THEN 'ADVANCE_RECEIVED' ELSE 'PAYMENT_RECEIVED' END,jsonb_build_object('amount',total,'idempotency_key',_idempotency_key,'balance_before',b.balance_due,'splits',_splits));
 RETURN public.ipd_bill_recalc(b.id);
END; $function$;

CREATE OR REPLACE FUNCTION public.ipd_bill_get_or_create(_admission_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END; $function$;

CREATE OR REPLACE FUNCTION public.ipd_bill_recalc(_bill_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  b public.ipd_bills;
  v_gross numeric := 0; v_disc numeric := 0; v_tax numeric := 0;
  v_net numeric := 0; v_adv numeric := 0; v_paid numeric := 0; v_refunded numeric := 0;
  v_bal numeric := 0; v_refund numeric := 0; v_status text;
BEGIN
  PERFORM public.ipd_require_permission((SELECT hospital_id FROM public.ipd_bills WHERE id=_bill_id),'read'); PERFORM 1 FROM public.ipd_bills WHERE id=_bill_id FOR UPDATE;
  SELECT * INTO b FROM public.ipd_bills WHERE id = _bill_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Bill not found'); END IF;

  SELECT COALESCE(SUM(total), 0) INTO v_gross
    FROM public.ipd_bill_items WHERE bill_id = _bill_id AND cancelled_at IS NULL;

  IF b.discount_type = 'percent' THEN
    v_disc := ROUND(v_gross * LEAST(GREATEST(COALESCE(b.discount_value, 0), 0), 100) / 100.0, 2);
  ELSE
    v_disc := LEAST(GREATEST(COALESCE(b.discount_value, 0), 0), GREATEST(v_gross, 0));
  END IF;

  v_tax := ROUND(GREATEST(v_gross - v_disc, 0) * COALESCE(b.tax_rate, 0) / 100.0, 2);
  v_net := GREATEST(v_gross - v_disc, 0) + v_tax;

  SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'advance'), 0),
         COALESCE(SUM(amount) FILTER (WHERE kind = 'payment'), 0),
         COALESCE(SUM(amount) FILTER (WHERE kind = 'refund'), 0)
    INTO v_adv, v_paid, v_refunded
    FROM public.ipd_bill_payments WHERE bill_id = _bill_id;

  v_paid := v_paid - v_refunded;

  v_bal := v_net - v_adv - v_paid;
  v_refund := GREATEST(-v_bal, 0);
  v_bal := GREATEST(v_bal, 0);

  IF b.status = 'CANCELLED' THEN
    v_status := 'CANCELLED';
  ELSIF v_bal <= 0.009 AND (v_adv + v_paid) > 0 THEN
    v_status := 'PAID';
  ELSIF (v_adv + v_paid) > 0 THEN
    v_status := 'PARTIALLY PAID';
  ELSIF b.finalized_at IS NOT NULL THEN
    v_status := 'FINAL';
  ELSE
    v_status := 'DRAFT';
  END IF;

  UPDATE public.ipd_bills SET
    gross_total = v_gross, discount_amount = v_disc, tax_amount = v_tax,
    net_total = v_net, advance_total = v_adv, paid_total = v_paid,
    balance_due = v_bal, refund_due = v_refund, status = v_status
  WHERE id = _bill_id;

  RETURN jsonb_build_object('success', true, 'gross', v_gross, 'discount', v_disc, 'tax', v_tax,
    'net', v_net, 'advance', v_adv, 'paid', v_paid, 'refunded', v_refunded,
    'balance', v_bal, 'refund', v_refund, 'status', v_status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ipd_require_permission(_hospital_id uuid, _operation text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to continue' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND (r.role='super_admin' OR (r.hospital_id=_hospital_id AND (r.role='hospital_admin' OR _operation='read' OR (_operation='admit' AND r.role='receptionist') OR (_operation='clinical' AND r.role='doctor') OR (_operation='nursing' AND r.role IN ('doctor','nurse')) OR (_operation='billing' AND r.role='receptionist') OR (_operation IN ('billing','sensitive_billing') AND r.role='staff' AND EXISTS(SELECT 1 FROM public.user_module_permissions m WHERE m.user_id=r.user_id AND m.hospital_id=_hospital_id AND m.module_id='accounts')))))) THEN RAISE EXCEPTION 'You are not authorized for this IPD operation' USING ERRCODE='42501'; END IF;
END; $function$;

CREATE OR REPLACE FUNCTION public.record_ipd_medication_administration(_admission_id uuid, _order_item_id uuid, _scheduled_at timestamp with time zone, _status text, _reason text, _request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END; $function$;

CREATE OR REPLACE FUNCTION public.record_ipd_observation(_admission_id uuid, _values jsonb, _request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END; $function$;

CREATE OR REPLACE FUNCTION public.set_ipd_bed_maintenance(_bed_id uuid, _maintenance boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.beds;
BEGIN
 SELECT * INTO b FROM public.beds WHERE id=_bed_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bed not found'; END IF;
 PERFORM public.ipd_require_permission(b.hospital_id,'admin');
 IF b.status='Occupied' OR b.admission_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.ipd_admissions WHERE bed_id=b.id AND status='Active') THEN RAISE EXCEPTION 'An occupied bed cannot be put under maintenance'; END IF;
 UPDATE public.beds SET status=CASE WHEN _maintenance THEN 'Under Maintenance' ELSE 'Available' END WHERE id=b.id;
 RETURN jsonb_build_object('success',true);
END; $function$;

CREATE OR REPLACE FUNCTION public.validate_ipd_admission_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
END; $function$;

CREATE TRIGGER integrity BEFORE INSERT OR UPDATE OR DELETE ON ipd_admissions FOR EACH ROW EXECUTE FUNCTION validate_ipd_admission_integrity(); CREATE TRIGGER audit AFTER INSERT OR UPDATE ON ipd_admissions FOR EACH ROW EXECUTE FUNCTION ipd_admission_record_audit();
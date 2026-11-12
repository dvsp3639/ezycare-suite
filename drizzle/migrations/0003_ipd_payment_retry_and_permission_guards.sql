ALTER TABLE public.ipd_bill_payments ADD COLUMN idempotency_key uuid,ADD COLUMN split_index integer,ADD COLUMN request_payload jsonb;
CREATE UNIQUE INDEX ipd_payment_retry_unique ON public.ipd_bill_payments(bill_id,idempotency_key,split_index) WHERE idempotency_key IS NOT NULL;
CREATE OR REPLACE FUNCTION public.ipd_bill_add_payment(_bill_id uuid,_kind text,_splits jsonb,_allow_excess boolean,_idempotency_key uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
  IF sp->>'mode' IS NULL OR sp->>'mode' NOT IN ('Cash','UPI','Card','Bank Transfer','Cheque') THEN RAISE EXCEPTION 'Invalid payment mode'; END IF;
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
END; $$;
REVOKE ALL ON FUNCTION public.ipd_bill_add_payment(uuid,text,jsonb,boolean,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ipd_bill_add_payment(uuid,text,jsonb,boolean,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.ipd_bill_add_payment(_bill_id uuid,_kind text,_splits jsonb,_allow_excess boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'Refresh this screen before collecting payment; safe retry protection is required'; END; $$;
CREATE OR REPLACE FUNCTION public.ipd_bill_add_custom_item(_bill_id uuid,_category text,_description text,_quantity numeric,_unit_price numeric,_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
END; $$;
DO $guard_existing_functions$
DECLARE r record;definition text;operation text;prefix text;
BEGIN
 FOR r IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('ipd_bill_add_refund','ipd_bill_set_discount','ipd_bill_set_tax','ipd_bill_remove_item','ipd_bill_cancel','ipd_bill_finalize','ipd_bill_post_final_adjustment','ipd_bill_sync_charges','ipd_bill_add_service_item','ipd_bill_recalc','transfer_ipd_bed','save_ipd_discharge','create_ipd_medication_order','cancel_ipd_medication_order') LOOP
  definition:=pg_get_functiondef(r.oid);
  IF r.proname='transfer_ipd_bed' THEN
   prefix:='PERFORM public.ipd_require_permission((SELECT hospital_id FROM public.ipd_admissions WHERE id=_admission_id),''admit''); PERFORM pg_advisory_xact_lock(hashtextextended((SELECT hospital_id::text FROM public.ipd_admissions WHERE id=_admission_id),812)); IF NOT EXISTS(SELECT 1 FROM public.ipd_admissions WHERE id=_admission_id AND status=''Active'') THEN RAISE EXCEPTION ''Only active admissions can transfer beds''; END IF;';
   definition:=replace(definition,'WHERE id = _adm.bed_id;','WHERE id = _adm.bed_id AND admission_id = _adm.id;');
  ELSIF r.proname IN ('save_ipd_discharge','create_ipd_medication_order') THEN
   prefix:='PERFORM public.ipd_require_permission((SELECT hospital_id FROM public.ipd_admissions WHERE id=_admission_id),''clinical''); IF NOT EXISTS(SELECT 1 FROM public.ipd_admissions WHERE id=_admission_id AND status=''Active'') THEN RAISE EXCEPTION ''This admission is closed; use an authorized correction''; END IF;';
  ELSIF r.proname='cancel_ipd_medication_order' THEN
   prefix:='PERFORM public.ipd_require_permission((SELECT hospital_id FROM public.prescription_orders WHERE id=_order_id),''clinical'');';
  ELSIF r.proname='ipd_bill_remove_item' THEN
   prefix:='PERFORM public.ipd_require_permission((SELECT hospital_id FROM public.ipd_bill_items WHERE id=_item_id),''sensitive_billing''); PERFORM 1 FROM public.ipd_bills WHERE id=(SELECT bill_id FROM public.ipd_bill_items WHERE id=_item_id) FOR UPDATE; IF NULLIF(btrim(_reason),'''') IS NULL THEN RAISE EXCEPTION ''A reason is required''; END IF;';
  ELSE
   operation:=CASE WHEN r.proname='ipd_bill_recalc' THEN 'read' WHEN r.proname IN ('ipd_bill_sync_charges','ipd_bill_add_service_item','ipd_bill_finalize') THEN 'billing' ELSE 'sensitive_billing' END;
   prefix:=format('PERFORM public.ipd_require_permission((SELECT hospital_id FROM public.ipd_bills WHERE id=_bill_id),%L); PERFORM 1 FROM public.ipd_bills WHERE id=_bill_id FOR UPDATE;',operation);
  END IF;
  definition:=regexp_replace(definition,E'\nBEGIN',E'\nBEGIN\n  '||prefix);
  EXECUTE definition;
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon',r.oid::regprocedure);
 END LOOP;
END; $guard_existing_functions$;
REVOKE INSERT,UPDATE,DELETE ON public.bed_transfers,public.discharge_summaries FROM authenticated;
REVOKE UPDATE,DELETE ON public.doctor_visit_notes,public.nurse_notes FROM authenticated;
CREATE POLICY ipd_doctor_note_authorized ON public.doctor_visit_notes AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(EXISTS(SELECT 1 FROM public.ipd_admissions a WHERE a.id=admission_id AND a.hospital_id=doctor_visit_notes.hospital_id AND a.status='Active') AND (public.has_role(auth.uid(),'doctor') OR public.has_role(auth.uid(),'hospital_admin') OR public.has_role(auth.uid(),'super_admin')));
CREATE POLICY ipd_nurse_note_authorized ON public.nurse_notes AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(EXISTS(SELECT 1 FROM public.ipd_admissions a WHERE a.id=admission_id AND a.hospital_id=nurse_notes.hospital_id AND a.status='Active') AND (public.has_role(auth.uid(),'nurse') OR public.has_role(auth.uid(),'doctor') OR public.has_role(auth.uid(),'hospital_admin') OR public.has_role(auth.uid(),'super_admin')));
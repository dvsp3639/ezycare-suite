-- Phases 4–6. Existing sale ledger remains authoritative; events evidence its collections/refunds.
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS posting_request_id uuid;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS posting_payload jsonb;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS patient_id uuid;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS admission_id uuid;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS prescription_order_id uuid;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS original_sale_id uuid;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS return_reason text;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS amount_refunded numeric NOT NULL DEFAULT 0;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.pharmacy_orders ADD COLUMN IF NOT EXISTS created_by_name text;
ALTER TABLE public.pharmacy_order_items ADD COLUMN IF NOT EXISTS prescription_item_id uuid;
ALTER TABLE public.pharmacy_order_items ADD COLUMN IF NOT EXISTS original_sale_item_id uuid;
ALTER TABLE public.pharmacy_order_items ADD COLUMN IF NOT EXISTS return_condition text;
ALTER TABLE public.pharmacy_order_items ADD COLUMN IF NOT EXISTS tax_amount numeric;
ALTER TABLE public.pharmacy_order_items ADD COLUMN IF NOT EXISTS net_amount numeric;
ALTER TABLE public.pharmacy_order_items ADD COLUMN IF NOT EXISTS unit_price numeric;
CREATE UNIQUE INDEX pharmacy_sale_request ON public.pharmacy_orders(hospital_id,posting_request_id) WHERE posting_request_id IS NOT NULL;
CREATE INDEX pharmacy_all_admission_issues ON public.pharmacy_orders(hospital_id,admission_id,id) WHERE admission_id IS NOT NULL;
CREATE TABLE public.pharmacy_payment_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id uuid NOT NULL,sale_id uuid NOT NULL,
 original_sale_id uuid,kind text NOT NULL,mode text NOT NULL,amount numeric NOT NULL,
 reference_no text,actor_id uuid NOT NULL,actor_name text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(kind IN ('collection','refund')),CHECK(mode IN ('Cash','UPI','Card')),CHECK(amount>0)
);
GRANT SELECT ON public.pharmacy_payment_events TO authenticated;
GRANT ALL ON public.pharmacy_payment_events TO service_role;
ALTER TABLE public.pharmacy_payment_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY pharmacy_payment_read ON public.pharmacy_payment_events FOR SELECT TO authenticated USING(public.user_in_hospital(auth.uid(),hospital_id));
CREATE OR REPLACE FUNCTION public.pharmacy_post_sale(_order jsonb,_items jsonb,_request_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h uuid;rx public.prescription_orders;p public.patients;m public.medicines;ri public.prescription_order_items;
 sale public.pharmacy_orders;prior public.pharmacy_orders;li public.pharmacy_order_items;orig public.pharmacy_order_items;
 it jsonb;pay jsonb;payload jsonb;req public.pharmacy_operation_requests;sid uuid:=gen_random_uuid();
 qty integer;subtotal numeric:=0;tax numeric:=0;disc numeric:=0;net numeric:=0;paid numeric:=0;refund numeric:=0;ret_qty integer;
 rate numeric;line_sub numeric;line_disc numeric;line_tax numeric;line_net numeric;discount_pct numeric;lines jsonb:='[]';
 is_return boolean;channel text;customer text;mode text;pending numeric;rxid uuid;rid uuid;scanid uuid;remaining numeric;
BEGIN
 IF auth.uid() IS NULL OR _request_id IS NULL THEN RAISE EXCEPTION 'Sign in and provide a durable sale request identity'; END IF;
 h:=NULLIF(_order->>'hospital_id','')::uuid;
 IF h IS NULL THEN
  SELECT CASE WHEN count(DISTINCT hospital_id)=1 THEN min(hospital_id::text)::uuid END INTO h FROM public.user_roles WHERE user_id=auth.uid() AND hospital_id IS NOT NULL;
 END IF;
 is_return:=COALESCE(_order->>'issue_type','') IN ('OP Return','IP Return');
 PERFORM public.pharmacy_require_permission(h,CASE WHEN is_return THEN 'return' ELSE 'sell' END);
 IF _order->>'issue_type' NOT IN ('OP Sale','IP Sale','Direct Sale','OP Return','IP Return') THEN RAISE EXCEPTION 'Invalid sale type'; END IF;
 IF jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items)=0 THEN RAISE EXCEPTION 'At least one medicine is required'; END IF;
 payload:=jsonb_build_object('order',_order,'items',_items);
 -- Hospital serialization also gives deterministic order across returns, medicines and prescriptions.
 PERFORM pg_advisory_xact_lock(hashtextextended(h::text,111));
 SELECT * INTO req FROM public.pharmacy_operation_requests WHERE hospital_id=h AND operation='sale' AND request_id=_request_id;
 IF FOUND THEN
  IF req.payload<>payload THEN RAISE EXCEPTION 'Sale retry details changed; recover the original posting first'; END IF;
  RETURN req.response;
 END IF;
 channel:=COALESCE(_order->>'sale_channel','Patient');
 IF channel NOT IN ('Patient','Direct') THEN RAISE EXCEPTION 'Invalid sale channel'; END IF;
 customer:=btrim(COALESCE(_order->>'customer_name',_order->>'patient_name',''));
 IF customer='' OR length(customer)>100 THEN RAISE EXCEPTION 'Customer name is required (maximum 100 characters)'; END IF;
 IF COALESCE(_order->>'customer_mobile','')<>'' AND (_order->>'customer_mobile') !~ '^[0-9 +()-]{7,20}$' THEN RAISE EXCEPTION 'Invalid customer mobile'; END IF;
 rxid:=NULLIF(_order->>'prescription_order_id','')::uuid;
 IF rxid IS NOT NULL THEN
  SELECT * INTO rx FROM public.prescription_orders WHERE id=rxid AND hospital_id=h FOR UPDATE;
  IF NOT FOUND OR rx.status NOT IN ('Pending','Accepted','Partially Dispensed') THEN RAISE EXCEPTION 'Prescription is unavailable or cancelled/completed'; END IF;
  IF channel<>'Patient' THEN RAISE EXCEPTION 'Prescription requires the linked patient'; END IF;
  SELECT * INTO p FROM public.patients WHERE id=rx.patient_id AND hospital_id=h;
 ELSE
  IF channel='Patient' AND NOT is_return THEN
   SELECT * INTO p FROM public.patients WHERE id=NULLIF(_order->>'patient_id','')::uuid AND hospital_id=h;
   IF NOT FOUND THEN RAISE EXCEPTION 'Select the patient belonging to this hospital'; END IF;
  END IF;
 END IF;
 scanid:=NULLIF(_order->>'prescription_scan_id','')::uuid;
 IF scanid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.prescription_scans WHERE id=scanid AND hospital_id=h) THEN RAISE EXCEPTION 'Invalid scan ownership'; END IF;
 IF is_return THEN
  SELECT * INTO prior FROM public.pharmacy_orders WHERE id=NULLIF(_order->>'original_sale_id','')::uuid AND hospital_id=h AND status='Completed' AND issue_type NOT LIKE '%Return%' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Original completed sale is required'; END IF;
  IF NULLIF(btrim(_order->>'return_reason'),'') IS NULL THEN RAISE EXCEPTION 'Return reason is required'; END IF;
  customer:=prior.customer_name;channel:=prior.sale_channel;
 END IF;
 discount_pct:=COALESCE((_order->>'discount_percent')::numeric,0);
 IF discount_pct::text IN ('NaN','Infinity','-Infinity') OR discount_pct<0 OR discount_pct>100 THEN RAISE EXCEPTION 'Discount must be between 0 and 100'; END IF;
 FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
  IF (it->>'quantity') IS NULL OR (it->>'quantity')::numeric::text IN ('NaN','Infinity','-Infinity') OR (it->>'quantity')::numeric<=0 OR (it->>'quantity')::numeric<>trunc((it->>'quantity')::numeric) THEN RAISE EXCEPTION 'Quantity must be a positive whole number'; END IF;
 END LOOP;
 -- Aggregate before availability checks; stock 5 with 3+3 must fail without posting anything.
 FOR it IN SELECT jsonb_build_object('medicine_id',v->>'medicine_id','quantity',sum((v->>'quantity')::integer)) FROM jsonb_array_elements(_items) v GROUP BY v->>'medicine_id' ORDER BY v->>'medicine_id' LOOP
  SELECT * INTO m FROM public.medicines WHERE id=NULLIF(it->>'medicine_id','')::uuid AND hospital_id=h FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Medicine batch does not belong to this hospital'; END IF;
  IF NOT is_return AND (m.is_active IS DISTINCT FROM true OR m.expiry_date IS NULL OR m.expiry_date<(now() AT TIME ZONE 'Asia/Kolkata')::date) THEN RAISE EXCEPTION 'Expired, inactive or unverified-expiry batch cannot be sold'; END IF;
  IF NOT is_return AND m.stock<(it->>'quantity')::integer THEN RAISE EXCEPTION 'Insufficient aggregate stock for %',m.name; END IF;
 END LOOP;
 FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
  qty:=(it->>'quantity')::integer;
  SELECT * INTO m FROM public.medicines WHERE id=(it->>'medicine_id')::uuid AND hospital_id=h;
  rid:=NULLIF(it->>'prescription_item_id','')::uuid;
  IF rxid IS NOT NULL THEN
   SELECT * INTO ri FROM public.prescription_order_items WHERE id=rid AND order_id=rxid AND hospital_id=h FOR UPDATE;
   IF NOT FOUND OR ri.status='Cancelled' OR ri.medicine_id IS DISTINCT FROM m.id THEN RAISE EXCEPTION 'Invalid, cancelled or mismatched prescription line'; END IF;
   SELECT sum((x->>'quantity')::integer) INTO remaining FROM jsonb_array_elements(_items) x WHERE x->>'prescription_item_id'=rid::text;
   IF remaining>ri.quantity-ri.quantity_dispensed THEN RAISE EXCEPTION 'Cannot dispense more than the prescribed remaining quantity'; END IF;
  ELSIF rid IS NOT NULL THEN RAISE EXCEPTION 'Prescription line requires its parent order'; END IF;
  IF is_return THEN
   SELECT * INTO orig FROM public.pharmacy_order_items WHERE id=NULLIF(it->>'original_sale_item_id','')::uuid AND order_id=prior.id AND medicine_id=m.id AND hospital_id=h FOR UPDATE;
   IF NOT FOUND OR orig.batch_no IS DISTINCT FROM m.batch_no THEN RAISE EXCEPTION 'Original sale line/batch is invalid'; END IF;
   SELECT COALESCE(sum(quantity),0) INTO ret_qty FROM public.pharmacy_order_items WHERE original_sale_item_id=orig.id;
   SELECT sum((x->>'quantity')::integer) INTO remaining FROM jsonb_array_elements(_items) x WHERE x->>'original_sale_item_id'=orig.id::text;
   IF ret_qty+remaining>orig.quantity THEN RAISE EXCEPTION 'Return exceeds originally issued quantity less prior returns'; END IF;
   IF it->>'return_condition' NOT IN ('saleable','damaged','expired') OR it->>'return_condition' IS NULL THEN RAISE EXCEPTION 'Return condition is required'; END IF;
   IF orig.net_amount IS NULL OR orig.tax_amount IS NULL OR orig.unit_price IS NULL THEN RAISE EXCEPTION 'Legacy sale economics require an approved audited review before return'; END IF;
   -- Cumulative proration preserves the exact original paise on the final return.
   line_net:=round(orig.net_amount*(ret_qty+qty)/orig.quantity,2)-round(orig.net_amount*ret_qty/orig.quantity,2);
   line_tax:=round(orig.tax_amount*(ret_qty+qty)/orig.quantity,2)-round(orig.tax_amount*ret_qty/orig.quantity,2);
   line_sub:=line_net-line_tax;line_disc:=0;rate:=orig.unit_price;
  ELSE
   IF m.selling_price IS NULL OR m.gst_percent IS NULL OR m.selling_price::text IN ('NaN','Infinity','-Infinity') OR m.gst_percent::text IN ('NaN','Infinity','-Infinity') OR m.selling_price<0 OR m.selling_price>m.mrp OR m.gst_percent<0 OR m.gst_percent>100 THEN RAISE EXCEPTION 'Configure selling price and tax before posting'; END IF;
   rate:=m.selling_price;line_sub:=round(rate*qty,2);line_disc:=round(line_sub*discount_pct/100,2);
   line_tax:=round((line_sub-line_disc)*m.gst_percent/100,2);line_net:=line_sub-line_disc+line_tax;
  END IF;
  subtotal:=subtotal+line_sub;disc:=disc+line_disc;tax:=tax+line_tax;net:=net+line_net;
  lines:=lines||jsonb_build_array(jsonb_build_object('input',it,'medicine',to_jsonb(m),'quantity',qty,'rate',rate,'subtotal',line_sub,'discount',line_disc,'tax',line_tax,'net',line_net));
 END LOOP;
 -- Payments contain actual collections only, never credit or assumed full payment.
 IF jsonb_typeof(COALESCE(_order->'payments','[]')) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid payment splits'; END IF;
 FOR pay IN SELECT * FROM jsonb_array_elements(COALESCE(_order->'payments','[]')) LOOP
  IF pay->>'mode' IS NULL OR pay->>'mode' NOT IN ('Cash','UPI','Card') OR pay->>'amount' IS NULL OR (pay->>'amount')::numeric::text IN ('NaN','Infinity','-Infinity') OR (pay->>'amount')::numeric<=0 OR round((pay->>'amount')::numeric,2)<>(pay->>'amount')::numeric THEN RAISE EXCEPTION 'Payment mode and positive paise amount are required'; END IF;
  paid:=paid+(pay->>'amount')::numeric;
 END LOOP;
 IF paid>net THEN RAISE EXCEPTION 'Payment exceeds bill amount'; END IF;
 IF is_return THEN
  SELECT COALESCE(sum(amount_refunded),0) INTO refund FROM public.pharmacy_orders WHERE original_sale_id=prior.id;
  IF paid>GREATEST(prior.amount_paid-refund,0) THEN RAISE EXCEPTION 'Refund exceeds original unrefunded collections'; END IF;
 END IF;
 INSERT INTO public.pharmacy_orders(id,hospital_id,issue_type,patient_name,registration_number,mobile,age,gender,doctor_name,issue_date,total_amount,discount,gst_amount,net_amount,payment_mode,status,sale_channel,customer_name,customer_mobile,completed_at,daycare_session_id,payments,amount_paid,payment_status,posting_request_id,posting_payload,patient_id,admission_id,prescription_order_id,original_sale_id,return_reason,amount_refunded,created_by,created_by_name,prescription_scan_id,invoice_no)
 VALUES(sid,h,_order->>'issue_type',CASE WHEN is_return THEN prior.patient_name ELSE COALESCE(p.name,customer) END,CASE WHEN is_return THEN prior.registration_number ELSE COALESCE(p.registration_number,'') END,COALESCE(p.mobile,_order->>'customer_mobile',''),p.age,COALESCE(p.gender,''),COALESCE(rx.doctor_name,''),(now() AT TIME ZONE 'Asia/Kolkata')::date,subtotal,disc,tax,net,CASE WHEN paid=0 THEN 'Credit' WHEN jsonb_array_length(_order->'payments')>1 THEN 'Split' ELSE _order->'payments'->0->>'mode' END,'Completed',channel,customer,COALESCE(_order->>'customer_mobile',''),now(),CASE WHEN is_return THEN prior.daycare_session_id ELSE rx.daycare_session_id END,COALESCE(_order->'payments','[]'),CASE WHEN is_return THEN 0 ELSE paid END,CASE WHEN is_return THEN CASE WHEN paid>0 THEN 'Refunded' ELSE 'Return Recorded' END WHEN paid=net THEN 'Paid' WHEN paid=0 THEN 'Credit' ELSE 'Partial' END,_request_id,payload,CASE WHEN is_return THEN prior.patient_id ELSE p.id END,CASE WHEN is_return THEN prior.admission_id ELSE rx.admission_id END,rxid,prior.id,_order->>'return_reason',CASE WHEN is_return THEN paid ELSE 0 END,auth.uid(),public.pharmacy_actor_name(),scanid,'PH-'||to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD')||'-'||upper(substr(replace(sid::text,'-',''),1,16))) RETURNING * INTO sale;
 PERFORM set_config('pharmacy.movement',CASE WHEN is_return THEN 'sale_return' ELSE 'sale' END,true);
 PERFORM set_config('pharmacy.source_table','pharmacy_orders',true);PERFORM set_config('pharmacy.source_id',sid::text,true);
 PERFORM set_config('pharmacy.reason',COALESCE(NULLIF(_order->>'return_reason',''),'Medicine dispensing'),true);
 FOR it IN SELECT * FROM jsonb_array_elements(lines) LOOP
  pay:=it->'input';qty:=(it->>'quantity')::integer;
  INSERT INTO public.pharmacy_order_items(hospital_id,order_id,medicine_id,medicine_name,batch_no,quantity,mrp,discount,gst_percent,amount,unit_price,tax_amount,net_amount,prescription_item_id,original_sale_item_id,return_condition)
  VALUES(h,sid,(it->'medicine'->>'id')::uuid,it->'medicine'->>'name',it->'medicine'->>'batch_no',qty,(it->>'rate')::numeric,(it->>'discount')::numeric,COALESCE((it->'medicine'->>'gst_percent')::numeric,0),(it->>'subtotal')::numeric-(it->>'discount')::numeric,(it->>'rate')::numeric,(it->>'tax')::numeric,(it->>'net')::numeric,NULLIF(pay->>'prescription_item_id','')::uuid,NULLIF(pay->>'original_sale_item_id','')::uuid,pay->>'return_condition');
  IF NOT is_return THEN UPDATE public.medicines SET stock=stock-qty,updated_at=now() WHERE id=(it->'medicine'->>'id')::uuid;
  ELSIF pay->>'return_condition'='saleable' AND (it->'medicine'->>'is_active')::boolean=true AND (it->'medicine'->>'expiry_date')::date>=(now() AT TIME ZONE 'Asia/Kolkata')::date THEN UPDATE public.medicines SET stock=stock+qty,updated_at=now() WHERE id=(it->'medicine'->>'id')::uuid;
  END IF;
  IF rxid IS NOT NULL THEN UPDATE public.prescription_order_items SET quantity_dispensed=quantity_dispensed+qty WHERE id=(pay->>'prescription_item_id')::uuid; END IF;
 END LOOP;
 FOR pay IN SELECT * FROM jsonb_array_elements(COALESCE(_order->'payments','[]')) LOOP
  INSERT INTO public.pharmacy_payment_events(hospital_id,sale_id,original_sale_id,kind,mode,amount,reference_no,actor_id,actor_name) VALUES(h,sid,prior.id,CASE WHEN is_return THEN 'refund' ELSE 'collection' END,pay->>'mode',(pay->>'amount')::numeric,pay->>'reference_no',auth.uid(),public.pharmacy_actor_name());
 END LOOP;
 IF rxid IS NOT NULL THEN
  SELECT COALESCE(sum(quantity-quantity_dispensed),0) INTO pending FROM public.prescription_order_items WHERE order_id=rxid AND status<>'Cancelled';
  UPDATE public.prescription_orders SET status=CASE WHEN pending=0 THEN 'Dispensed' ELSE 'Partially Dispensed' END,pharmacy_order_id=COALESCE(pharmacy_order_id,sid),dispensed_by=auth.uid(),dispensed_by_name=public.pharmacy_actor_name(),dispensed_at=COALESCE(dispensed_at,now()),completed_at=CASE WHEN pending=0 THEN now() END WHERE id=rxid;
 END IF;
 IF scanid IS NOT NULL THEN UPDATE public.prescription_scans SET status='dispensed',pharmacy_order_id=sid,dispensed_by=auth.uid(),dispensed_at=now() WHERE id=scanid; END IF;
 PERFORM public.pharmacy_log(h,CASE WHEN is_return THEN 'RETURN_POSTED' ELSE 'SALE_POSTED' END,'pharmacy_orders',sid,COALESCE(NULLIF(_order->>'return_reason',''),'Confirmed dispensing'),NULL,to_jsonb(sale));
 INSERT INTO public.pharmacy_operation_requests(hospital_id,operation,request_id,payload,response,actor_id) VALUES(h,'sale',_request_id,payload,to_jsonb(sale),auth.uid());
 RETURN to_jsonb(sale);
END $$;
REVOKE ALL ON FUNCTION public.pharmacy_post_sale(jsonb,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pharmacy_post_sale(jsonb,jsonb,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.create_pharmacy_sale(_order jsonb,_items jsonb) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT public.pharmacy_post_sale(_order,_items,NULLIF(_order->>'posting_request_id','')::uuid) $$;
REVOKE ALL ON FUNCTION public.create_pharmacy_sale(jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_pharmacy_sale(jsonb,jsonb) TO authenticated;
-- Separate status posting is unsafe: only confirm an already atomically linked issue.
CREATE OR REPLACE FUNCTION public.record_prescription_dispense(_order_id uuid,_items jsonb,_pharmacy_order_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.prescription_orders;
BEGIN
 SELECT * INTO o FROM public.prescription_orders WHERE id=_order_id;
 PERFORM public.pharmacy_require_permission(o.hospital_id,'dispense');
 IF NOT EXISTS(SELECT 1 FROM public.pharmacy_orders WHERE id=_pharmacy_order_id AND prescription_order_id=o.id AND hospital_id=o.hospital_id AND posting_request_id IS NOT NULL) THEN RAISE EXCEPTION 'Dispense medicines through the atomic Pharmacy sale'; END IF;
 RETURN jsonb_build_object('order_id',o.id,'status',o.status,'changed',false);
END $$;
CREATE OR REPLACE FUNCTION public.complete_prescription_order(_order_id uuid,_pharmacy_order_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT public.record_prescription_dispense(_order_id,'[]'::jsonb,_pharmacy_order_id) $$;

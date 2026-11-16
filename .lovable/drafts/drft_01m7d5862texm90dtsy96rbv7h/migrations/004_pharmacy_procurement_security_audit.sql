-- Phases 8–10. No historical invoice correction/merge; serialize future receipts.
CREATE OR REPLACE FUNCTION public.import_purchase_invoice(_supplier jsonb,_invoice jsonb,_items jsonb,_audit jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE h uuid;v public.vendors;m public.medicines;it jsonb;bid uuid:=gen_random_uuid();mid uuid;
 qty integer;free integer;rate numeric;gst numeric;amount numeric;subtotal numeric:=0;tax numeric:=0;total numeric;discount numeric;roundoff numeric;
 req public.pharmacy_operation_requests;payload jsonb;k uuid;result jsonb;n integer:=0;cnt integer;
BEGIN
 SELECT CASE WHEN count(DISTINCT hospital_id)=1 THEN min(hospital_id::text)::uuid END INTO h FROM public.user_roles WHERE user_id=auth.uid() AND hospital_id IS NOT NULL;
 PERFORM public.pharmacy_require_permission(h,'procure');
 k:=NULLIF(_audit->>'request_id','')::uuid;
 IF k IS NULL THEN RAISE EXCEPTION 'A durable receipt request identity is required'; END IF;
 IF COALESCE((_audit->>'force')::boolean,false) THEN RAISE EXCEPTION 'Force duplicate import is not permitted; use an approved audited correction'; END IF;
 IF NULLIF(btrim(_invoice->>'invoiceNo'),'') IS NULL OR NULLIF(btrim(_supplier->>'name'),'') IS NULL THEN RAISE EXCEPTION 'Supplier and original invoice number are required'; END IF;
 IF jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items)=0 THEN RAISE EXCEPTION 'Purchase lines are required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(h::text,111));
 payload:=jsonb_build_object('supplier',_supplier,'invoice',_invoice,'items',_items);
 SELECT * INTO req FROM public.pharmacy_operation_requests WHERE hospital_id=h AND operation='receipt' AND request_id=k;
 IF FOUND THEN IF req.payload<>payload THEN RAISE EXCEPTION 'Receipt retry content changed'; END IF;RETURN req.response; END IF;
 IF EXISTS(SELECT 1 FROM public.purchase_bills WHERE hospital_id=h AND lower(btrim(invoice_no))=lower(btrim(_invoice->>'invoiceNo')) AND lower(btrim(vendor))=lower(btrim(_supplier->>'name'))) THEN RAISE EXCEPTION 'duplicate_invoice: Supplier invoice already exists'; END IF;
 IF NULLIF(_supplier->>'vendorId','') IS NOT NULL THEN
  SELECT * INTO v FROM public.vendors WHERE id=(_supplier->>'vendorId')::uuid AND hospital_id=h FOR UPDATE;
  IF NOT FOUND OR lower(btrim(v.name))<>lower(btrim(_supplier->>'name')) THEN RAISE EXCEPTION 'Supplier identity mismatch'; END IF;
 ELSE
  SELECT count(*) INTO cnt FROM public.vendors WHERE hospital_id=h AND lower(btrim(name))=lower(btrim(_supplier->>'name'));
  IF cnt>1 THEN RAISE EXCEPTION 'Ambiguous supplier; choose the existing supplier'; END IF;
  SELECT * INTO v FROM public.vendors WHERE hospital_id=h AND lower(btrim(name))=lower(btrim(_supplier->>'name')) FOR UPDATE;
  IF NOT FOUND THEN INSERT INTO public.vendors(hospital_id,name,gst_no,contact,address) VALUES(h,btrim(_supplier->>'name'),COALESCE(_supplier->>'gst',''),COALESCE(_supplier->>'contact',''),_supplier->>'address') RETURNING * INTO v; END IF;
 END IF;
 IF v.status IS DISTINCT FROM 'Active' THEN RAISE EXCEPTION 'Supplier is inactive'; END IF;
 FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
  IF NULLIF(btrim(it->>'name'),'') IS NULL OR NULLIF(btrim(it->>'batchNo'),'') IS NULL OR NULLIF(it->>'expiryDate','') IS NULL THEN RAISE EXCEPTION 'Name, batch and expiry are required for each receipt line'; END IF;
  qty:=(it->>'quantity')::integer;free:=COALESCE((it->>'freeQuantity')::integer,0);rate:=(it->>'purchaseRate')::numeric;gst:=(it->>'gstPercent')::numeric;
  IF qty IS NULL OR qty<0 OR free<0 OR qty+free<=0 OR rate IS NULL OR rate<0 OR rate::text IN ('NaN','Infinity','-Infinity') OR gst IS NULL OR gst<0 OR gst>100 OR gst::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid receipt quantity, cost or tax'; END IF;
  IF NULLIF(it->>'sellingRate','') IS NULL OR (it->>'sellingRate')::numeric<0 OR (it->>'sellingRate')::numeric>(it->>'mrp')::numeric OR (it->>'mrp')::numeric<0 THEN RAISE EXCEPTION 'Configured selling price and MRP are required'; END IF;
  amount:=round(qty*rate,2);subtotal:=subtotal+amount;tax:=tax+round(amount*gst/100,2);
 END LOOP;
 discount:=COALESCE((_invoice->>'discount')::numeric,0);roundoff:=COALESCE((_invoice->>'roundOff')::numeric,0);
 IF discount<0 OR discount>subtotal OR discount::text IN ('NaN','Infinity','-Infinity') OR roundoff::text IN ('NaN','Infinity','-Infinity') OR abs(roundoff)>1 THEN RAISE EXCEPTION 'Invalid invoice discount or round-off'; END IF;
 total:=subtotal+tax-discount+roundoff;
 IF COALESCE((_invoice->>'netPayable')::numeric,(_invoice->>'totalAmount')::numeric) IS DISTINCT FROM total THEN RAISE EXCEPTION 'Invoice total does not match verified purchase economics'; END IF;
 INSERT INTO public.purchase_bills(id,hospital_id,bill_type,vendor,vendor_id,invoice_no,bill_date,received_date,payment_terms,credit_days,due_date,subtotal,gst_amount,discount,total_amount,net_payable,round_off,payment_mode,payment_status,approval_status,approved_at,imported_at,imported_by,verified_by,verified_by_name,approved_by,approved_by_name,source_files,manual_corrections,extracted_payload)
 VALUES(bid,h,'Pharmacy',v.name,v.id,btrim(_invoice->>'invoiceNo'),COALESCE(NULLIF(_invoice->>'invoiceDate','')::date,(now() AT TIME ZONE 'Asia/Kolkata')::date),(now() AT TIME ZONE 'Asia/Kolkata')::date,COALESCE(v.payment_terms,'Credit'),COALESCE(v.credit_days,0),COALESCE(NULLIF(_invoice->>'invoiceDate','')::date,(now() AT TIME ZONE 'Asia/Kolkata')::date)+COALESCE(v.credit_days,0),subtotal,tax,discount,total,total,roundoff,'Pending','UNPAID','Approved',now(),now(),auth.uid(),auth.uid(),public.pharmacy_actor_name(),auth.uid(),public.pharmacy_actor_name(),COALESCE(_audit->'source_files','[]'),COALESCE(_audit->'manual_corrections','[]'),payload);
 PERFORM set_config('pharmacy.movement','receipt',true);PERFORM set_config('pharmacy.source_table','purchase_bills',true);PERFORM set_config('pharmacy.source_id',bid::text,true);PERFORM set_config('pharmacy.reason','Verified supplier invoice receipt',true);
 FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
  qty:=(it->>'quantity')::integer;free:=COALESCE((it->>'freeQuantity')::integer,0);rate:=(it->>'purchaseRate')::numeric;gst:=(it->>'gstPercent')::numeric;
  SELECT count(*) INTO cnt FROM public.medicines WHERE hospital_id=h AND lower(name)=lower(btrim(it->>'name')) AND COALESCE(lower(strength),'')=COALESCE(lower(it->>'strength'),'') AND batch_no=it->>'batchNo' AND expiry_date=(it->>'expiryDate')::date;
  IF cnt>1 THEN RAISE EXCEPTION 'Ambiguous existing batch; requires inventory review'; END IF;
  SELECT * INTO m FROM public.medicines WHERE hospital_id=h AND lower(name)=lower(btrim(it->>'name')) AND COALESCE(lower(strength),'')=COALESCE(lower(it->>'strength'),'') AND batch_no=it->>'batchNo' AND expiry_date=(it->>'expiryDate')::date FOR UPDATE;
  IF FOUND THEN mid:=m.id;UPDATE public.medicines SET stock=stock+qty+free,updated_at=now() WHERE id=mid;
  ELSE INSERT INTO public.medicines(hospital_id,name,strength,manufacturer,generic_name,batch_no,expiry_date,mrp,selling_price,gst_percent,stock,is_active)
   VALUES(h,btrim(it->>'name'),it->>'strength',it->>'manufacturer',COALESCE(it->>'genericName',''),it->>'batchNo',(it->>'expiryDate')::date,(it->>'mrp')::numeric,(it->>'sellingRate')::numeric,gst,qty+free,true) RETURNING id INTO mid;
  END IF;
  INSERT INTO public.purchase_bill_items(hospital_id,purchase_bill_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,free_quantity,purchase_rate,mrp,selling_rate,gst_percent,amount)
  VALUES(h,bid,mid,btrim(it->>'name'),it->>'batchNo',(it->>'expiryDate')::date,qty,free,rate,(it->>'mrp')::numeric,(it->>'sellingRate')::numeric,gst,round(qty*rate,2));n:=n+1;
 END LOOP;
 -- Reuse existing payable ownership; no second vendor ledger.
 PERFORM public.recalc_purchase_bill_payable(bid);
 PERFORM public.pharmacy_log(h,'RECEIPT_POSTED','purchase_bills',bid,'Verified supplier invoice',NULL,payload);
 result:=jsonb_build_object('bill_id',bid,'approval_status','Approved','total_items',n);
 INSERT INTO public.pharmacy_operation_requests(hospital_id,operation,request_id,payload,response,actor_id) VALUES(h,'receipt',k,payload,result,auth.uid());
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.pharmacy_history_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Clinical, financial and audit history cannot be deleted'; END IF;
 IF current_user IN ('authenticated','anon') THEN RAISE EXCEPTION 'Use the authorized Pharmacy workflow' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME IN ('pharmacy_audit_events','pharmacy_stock_movements','pharmacy_payment_events','pharmacy_operation_requests') AND TG_OP='UPDATE' THEN RAISE EXCEPTION 'Audit and payment events are append-only'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pharmacy_sale_history BEFORE INSERT OR UPDATE OR DELETE ON public.pharmacy_orders FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_sale_line_history BEFORE INSERT OR UPDATE OR DELETE ON public.pharmacy_order_items FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_prescription_history BEFORE INSERT OR UPDATE OR DELETE ON public.prescription_orders FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_prescription_line_history BEFORE INSERT OR UPDATE OR DELETE ON public.prescription_order_items FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_audit_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.pharmacy_audit_events FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_movement_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.pharmacy_stock_movements FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_payment_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.pharmacy_payment_events FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE TRIGGER pharmacy_request_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.pharmacy_operation_requests FOR EACH ROW EXECUTE FUNCTION public.pharmacy_history_guard();
CREATE OR REPLACE FUNCTION public.accept_prescription_order(_order_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.prescription_orders;
BEGIN
 SELECT * INTO o FROM public.prescription_orders WHERE id=_order_id FOR UPDATE;PERFORM public.pharmacy_require_permission(o.hospital_id,'dispense');
 IF o.status NOT IN ('Pending','Accepted','Partially Dispensed') THEN RAISE EXCEPTION 'Prescription is closed'; END IF;
 IF o.status='Pending' THEN UPDATE public.prescription_orders SET status='Accepted',accepted_at=now(),accepted_by=auth.uid() WHERE id=o.id; END IF;
 RETURN jsonb_build_object('order_id',o.id,'status','Accepted','changed',o.status='Pending');
END $$;
CREATE OR REPLACE FUNCTION public.cancel_prescription_order_item(_item_id uuid,_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i public.prescription_order_items;o public.prescription_orders;n integer;
BEGIN
 SELECT * INTO i FROM public.prescription_order_items WHERE id=_item_id;SELECT * INTO o FROM public.prescription_orders WHERE id=i.order_id FOR UPDATE;
 PERFORM public.pharmacy_require_permission(o.hospital_id,'dispense');
 SELECT * INTO i FROM public.prescription_order_items WHERE id=_item_id FOR UPDATE;
 IF NULLIF(btrim(_reason),'') IS NULL THEN RAISE EXCEPTION 'Cancellation reason is required'; END IF;
 IF o.status NOT IN ('Pending','Accepted','Partially Dispensed') OR i.quantity_dispensed>0 THEN RAISE EXCEPTION 'Issued clinical history cannot be cancelled; use return/correction'; END IF;
 UPDATE public.prescription_order_items SET status='Cancelled',cancel_reason=btrim(_reason),cancelled_at=now(),cancelled_by=auth.uid(),cancelled_by_name=public.pharmacy_actor_name() WHERE id=i.id;
 SELECT count(*) INTO n FROM public.prescription_order_items WHERE order_id=o.id AND status<>'Cancelled';
 IF n=0 THEN UPDATE public.prescription_orders SET status='Cancelled' WHERE id=o.id;END IF;
 PERFORM public.pharmacy_log(o.hospital_id,'PRESCRIPTION_LINE_CANCELLED','prescription_order_items',i.id,_reason,to_jsonb(i),(SELECT to_jsonb(x) FROM public.prescription_order_items x WHERE id=i.id));
 RETURN jsonb_build_object('order_id',o.id,'remaining_items',n,'order_status',CASE WHEN n=0 THEN 'Cancelled' ELSE o.status END);
END $$;
REVOKE ALL ON FUNCTION public.import_purchase_invoice(jsonb,jsonb,jsonb,jsonb), public.accept_prescription_order(uuid), public.cancel_prescription_order_item(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.import_purchase_invoice(jsonb,jsonb,jsonb,jsonb), public.accept_prescription_order(uuid), public.cancel_prescription_order_item(uuid,text) TO authenticated;

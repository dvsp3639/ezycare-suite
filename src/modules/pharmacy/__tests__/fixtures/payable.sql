CREATE FUNCTION public.recalc_purchase_bill_payable(_bill_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _total numeric;_paid numeric;_credit numeric;_out numeric;_due date;_status text;
BEGIN
 SELECT COALESCE(NULLIF(net_payable,0),total_amount,0),COALESCE(due_date,bill_date+COALESCE(credit_days,0)) INTO _total,_due FROM public.purchase_bills WHERE id=_bill_id;
 IF NOT FOUND THEN RETURN;END IF;
 SELECT COALESCE(sum(amount),0) INTO _paid FROM public.vendor_payments WHERE purchase_bill_id=_bill_id AND kind IN ('payment','advance_allocation');
 SELECT COALESCE(sum(total_value),0) INTO _credit FROM public.purchase_returns WHERE purchase_bill_id=_bill_id;
 _out:=GREATEST(round(_total-_paid-_credit,2),0);
 _status:=CASE WHEN _out<=0.009 THEN 'PAID' WHEN _due<CURRENT_DATE THEN 'OVERDUE' WHEN _paid>0 OR _credit>0 THEN 'PARTIALLY PAID' ELSE 'UNPAID' END;
 UPDATE public.purchase_bills SET paid_amount=_paid,credit_amount=_credit,outstanding_amount=_out,due_date=_due,payment_status=_status,updated_at=now() WHERE id=_bill_id;
END $$;

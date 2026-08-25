GRANT SELECT ON public.ipd_bills TO authenticated;
GRANT SELECT ON public.ipd_bill_items TO authenticated;
GRANT SELECT ON public.ipd_bill_payments TO authenticated;
GRANT SELECT ON public.ipd_bill_audit TO authenticated;
GRANT ALL ON public.ipd_bills TO service_role;
GRANT ALL ON public.ipd_bill_items TO service_role;
GRANT ALL ON public.ipd_bill_payments TO service_role;
GRANT ALL ON public.ipd_bill_audit TO service_role;
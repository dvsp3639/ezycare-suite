REVOKE ALL ON FUNCTION public.notify_stock_adjustment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_low_medicine_stock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_prescription_order() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_lab_order() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_ipd_admission() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_appointment() FROM PUBLIC, anon, authenticated;
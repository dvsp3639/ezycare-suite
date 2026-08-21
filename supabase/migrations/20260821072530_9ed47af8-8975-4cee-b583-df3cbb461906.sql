-- Revoke anonymous/public EXECUTE on SECURITY DEFINER functions; keep signed-in staff access.
REVOKE ALL ON FUNCTION public.book_opd_appointment(uuid, text, date, text, text, uuid, text, numeric, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_opd_appointment(uuid, text, date, text, text, uuid, text, numeric, text, text, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.daycare_collect_payment(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daycare_collect_payment(uuid, jsonb, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.daycare_exchange_medicine(uuid, numeric, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daycare_exchange_medicine(uuid, numeric, uuid, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.daycare_issue_medicine(uuid, uuid, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daycare_issue_medicine(uuid, uuid, numeric, numeric, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.daycare_return_medicine(uuid, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daycare_return_medicine(uuid, numeric, text, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.daycare_send_medicines_to_pharmacy(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daycare_send_medicines_to_pharmacy(uuid, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.hospital_reg_prefix(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hospital_reg_prefix(uuid) TO authenticated, service_role;

-- Internal-only helpers: trigger function and bill recalculation
REVOKE ALL ON FUNCTION public.assign_lab_order_ids() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_lab_order_ids() TO service_role;

REVOKE ALL ON FUNCTION public.recalc_daycare_bill(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalc_daycare_bill(uuid) TO authenticated, service_role;
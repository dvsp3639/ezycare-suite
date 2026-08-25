-- Internal trigger helpers: no one should call these directly
REVOKE ALL ON FUNCTION public.ipd_actor_name() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.link_ipd_admission_to_opd() FROM PUBLIC, anon, authenticated;

-- IPD billing RPCs: signed-in staff only
REVOKE ALL ON FUNCTION public.ipd_bill_log(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.ipd_bill_get_or_create(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ipd_bill_add_custom_item(uuid, text, text, numeric, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ipd_bill_add_payment(uuid, text, jsonb, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ipd_bill_cancel(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ipd_bill_finalize(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ipd_bill_recalc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ipd_bill_remove_item(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ipd_bill_set_discount(uuid, text, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ipd_bill_set_tax(uuid, numeric) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.ipd_bill_get_or_create(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_add_custom_item(uuid, text, text, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_add_payment(uuid, text, jsonb, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_cancel(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_finalize(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_recalc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_remove_item(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_set_discount(uuid, text, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ipd_bill_set_tax(uuid, numeric) TO authenticated;
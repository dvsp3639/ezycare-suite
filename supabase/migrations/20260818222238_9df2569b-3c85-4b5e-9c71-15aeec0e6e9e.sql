REVOKE EXECUTE ON FUNCTION public.upsert_prescription_order(uuid, jsonb, text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.complete_prescription_order(uuid, uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.upsert_prescription_order(uuid, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_prescription_order(uuid, uuid) TO authenticated;
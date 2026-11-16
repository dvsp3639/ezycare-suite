-- Emergency fail-closed rollback: privileged maintenance connection only.
-- Never restore the audited vulnerable bodies or permissive SELECT policy.
REVOKE ALL ON FUNCTION public.request_stock_adjustment(text,uuid,text,text,numeric,text,text), public.review_stock_adjustment(uuid,boolean,text),public.notification_resolve(uuid,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
-- Retain the audit, RLS, ownership and immutable-history guards and all rows.
-- After a corrected forward migration passes the staging matrix, explicitly
-- regrant only authenticated execution on validated replacement functions.

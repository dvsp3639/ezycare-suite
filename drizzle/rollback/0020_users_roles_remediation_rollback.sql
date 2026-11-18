-- Rollback for 0020 users/roles remediation. Restores the previous module-permission policies and removes the new functions.
-- The audit and revocation tables are KEPT (renamed retention is not needed): they contain history and must not be dropped.
-- Revoked memberships are NOT automatically restored; reactivate them first if required.
DROP FUNCTION IF EXISTS public.reactivate_hospital_user(uuid);
DROP FUNCTION IF EXISTS public.deactivate_hospital_user(uuid, text);
DROP FUNCTION IF EXISTS public.record_hospital_user_action(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.authorize_hospital_user_action(uuid, text);
DROP FUNCTION IF EXISTS public.update_hospital_user(uuid, text, text, text, text, text[]);
DROP FUNCTION IF EXISTS public.provision_hospital_user(uuid, uuid, text, text, text, text[]);
DROP FUNCTION IF EXISTS public.hospital_user_directory(uuid);
DROP FUNCTION IF EXISTS public.log_user_access_attempt(uuid, text, uuid, text, text);
DROP FUNCTION IF EXISTS public.uam_require_admin(uuid, text, uuid, uuid);
DROP FUNCTION IF EXISTS public.uam_manageable(text);
DROP FUNCTION IF EXISTS public.uam_valid_modules(text[]);
ALTER TABLE public.user_module_permissions ADD CONSTRAINT user_module_permissions_user_id_module_id_key UNIQUE (user_id, module_id);
ALTER TABLE public.user_module_permissions DROP CONSTRAINT IF EXISTS user_module_permissions_user_hospital_module_key;
DROP POLICY IF EXISTS user_module_permissions_hospital_admin_read ON public.user_module_permissions;
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.user_module_permissions TO authenticated;
CREATE POLICY hospital_access_user_module_permissions ON public.user_module_permissions FOR ALL TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid())) WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()));
CREATE POLICY user_module_permissions_admin_insert ON public.user_module_permissions FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY user_module_permissions_admin_update ON public.user_module_permissions FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY user_module_permissions_admin_delete ON public.user_module_permissions FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin'));
-- uam_is_hospital_admin is kept because the retained audit/revocation read policies use it.

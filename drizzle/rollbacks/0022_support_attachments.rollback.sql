-- Rollback for 0022_support_attachments. Review before use. Keeps uploaded objects in storage.
BEGIN;
DROP POLICY IF EXISTS support_attach_upload ON storage.objects;
DROP POLICY IF EXISTS support_attach_download ON storage.objects;
CREATE POLICY support_attach_super_admin_all ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'support-attachments' AND public.has_role(auth.uid(),'super_admin'))
  WITH CHECK (bucket_id = 'support-attachments' AND public.has_role(auth.uid(),'super_admin'));
CREATE POLICY support_attach_hospital_admin_own ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'support-attachments' AND public.has_role(auth.uid(),'hospital_admin') AND (storage.foldername(name))[1] = public.get_user_hospital_id(auth.uid())::text)
  WITH CHECK (bucket_id = 'support-attachments' AND public.has_role(auth.uid(),'hospital_admin') AND (storage.foldername(name))[1] = public.get_user_hospital_id(auth.uid())::text);
DROP FUNCTION IF EXISTS public.support_log_attachment_access(uuid);
DROP FUNCTION IF EXISTS public.support_confirm_attachment(uuid);
DROP FUNCTION IF EXISTS public.support_register_attachment(uuid,text,text,integer,text);
-- Attachment metadata is history: rename instead of dropping.
DROP POLICY IF EXISTS support_attach_read ON public.support_ticket_attachments;
ALTER TABLE IF EXISTS public.support_ticket_attachments RENAME TO support_ticket_attachments_rolled_back;
COMMIT;

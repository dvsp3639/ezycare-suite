-- Rollback for 0023. Restores the 0022 storage policies (note: those policies cannot see pending rows,
-- so uploads would fail again) and leaves the stricter file-name cleaning in place (harmless).
BEGIN;
DROP POLICY IF EXISTS support_attach_upload ON storage.objects;
DROP POLICY IF EXISTS support_attach_download ON storage.objects;
CREATE POLICY support_attach_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'support-attachments' AND EXISTS (SELECT 1 FROM public.support_ticket_attachments a WHERE a.storage_path = name AND a.status = 'pending' AND a.uploaded_by = auth.uid()));
CREATE POLICY support_attach_download ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'support-attachments' AND EXISTS (SELECT 1 FROM public.support_ticket_attachments a WHERE a.storage_path = name AND ((a.status = 'ready' AND (public.support_is_platform(auth.uid()) OR public.support_is_hospital_admin(auth.uid(), a.hospital_id))) OR (a.status = 'pending' AND a.uploaded_by = auth.uid()))));
DROP FUNCTION IF EXISTS public.support_can_upload_object(text);
DROP FUNCTION IF EXISTS public.support_can_read_object(text);
COMMIT;

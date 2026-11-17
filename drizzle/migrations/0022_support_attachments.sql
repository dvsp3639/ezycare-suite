
-- Rollback: drizzle/rollbacks/0022_support_attachments.rollback.sql
CREATE TABLE public.support_ticket_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE RESTRICT,
  hospital_id uuid NOT NULL,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 120),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf','image/png','image/jpeg','image/webp','text/plain')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready')),
  uploaded_by uuid NOT NULL,
  request_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  UNIQUE (uploaded_by, request_key)
);
CREATE INDEX idx_support_attach_ticket ON public.support_ticket_attachments(ticket_id, created_at);
GRANT SELECT ON public.support_ticket_attachments TO authenticated;
GRANT ALL ON public.support_ticket_attachments TO service_role;
ALTER TABLE public.support_ticket_attachments ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_attach_read ON public.support_ticket_attachments FOR SELECT TO authenticated
  USING (status = 'ready' AND (public.support_is_platform(auth.uid()) OR public.support_is_hospital_admin(auth.uid(), hospital_id)));
CREATE TRIGGER trg_support_attach_no_delete BEFORE DELETE ON public.support_ticket_attachments
  FOR EACH ROW EXECUTE FUNCTION public.support_immutable_guard();

CREATE OR REPLACE FUNCTION public.support_register_attachment(_ticket_id uuid, _file_name text, _mime text, _size integer, _request_key text)
RETURNS SETOF public.support_ticket_attachments LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _t record; _id uuid; _clean text; _n int;
BEGIN
  SELECT id INTO _id FROM public.support_ticket_attachments WHERE uploaded_by=_uid AND request_key=_request_key;
  IF _id IS NOT NULL THEN RETURN QUERY SELECT * FROM public.support_ticket_attachments WHERE id=_id; RETURN; END IF;
  SELECT id, hospital_id, status::text AS status, archived_at INTO _t FROM public.support_tickets WHERE id=_ticket_id FOR UPDATE;
  IF _t.id IS NULL OR NOT (public.support_is_platform(_uid) OR public.support_is_hospital_admin(_uid, _t.hospital_id)) THEN
    RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  IF _t.status = 'closed' OR _t.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Closed tickets cannot receive attachments' USING ERRCODE='42501'; END IF;
  IF _mime NOT IN ('application/pdf','image/png','image/jpeg','image/webp','text/plain') THEN RAISE EXCEPTION 'File type not allowed' USING ERRCODE='22023'; END IF;
  IF _size IS NULL OR _size <= 0 OR _size > 10485760 THEN RAISE EXCEPTION 'Files must be at most 10 MB' USING ERRCODE='22023'; END IF;
  SELECT count(*) INTO _n FROM public.support_ticket_attachments WHERE ticket_id=_t.id AND (status='ready' OR created_at > now() - interval '1 hour');
  IF _n >= 5 THEN RAISE EXCEPTION 'A ticket can have at most 5 attachments' USING ERRCODE='22023'; END IF;
  _clean := left(regexp_replace(coalesce(_file_name,'file'), '[^A-Za-z0-9._-]+', '_', 'g'), 120);
  INSERT INTO public.support_ticket_attachments(ticket_id, hospital_id, storage_path, file_name, mime_type, size_bytes, uploaded_by, request_key)
  VALUES (_t.id, _t.hospital_id, _t.hospital_id || '/' || _t.id || '/' || gen_random_uuid() || '-' || _clean, _clean, _mime, _size, _uid, _request_key)
  RETURNING id INTO _id;
  RETURN QUERY SELECT * FROM public.support_ticket_attachments WHERE id=_id;
END $$;

CREATE OR REPLACE FUNCTION public.support_confirm_attachment(_attachment_id uuid)
RETURNS SETOF public.support_ticket_attachments LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _uid uuid := auth.uid(); _a record; _obj record;
BEGIN
  SELECT * INTO _a FROM public.support_ticket_attachments WHERE id=_attachment_id FOR UPDATE;
  IF _a.id IS NULL OR _a.uploaded_by <> _uid THEN RAISE EXCEPTION 'Attachment not found' USING ERRCODE='P0002'; END IF;
  IF _a.status = 'ready' THEN RETURN QUERY SELECT * FROM public.support_ticket_attachments WHERE id=_a.id; RETURN; END IF;
  SELECT name, (metadata->>'size')::bigint AS size, metadata->>'mimetype' AS mime INTO _obj
    FROM storage.objects WHERE bucket_id='support-attachments' AND name=_a.storage_path;
  IF _obj.name IS NULL THEN RAISE EXCEPTION 'Uploaded file not found' USING ERRCODE='P0002'; END IF;
  IF _obj.size IS NOT NULL AND _obj.size > 10485760 THEN RAISE EXCEPTION 'File too large' USING ERRCODE='22023'; END IF;
  IF _obj.mime IS NOT NULL AND _obj.mime <> _a.mime_type THEN RAISE EXCEPTION 'Stored file type does not match' USING ERRCODE='22023'; END IF;
  UPDATE public.support_ticket_attachments SET status='ready', confirmed_at=now(), size_bytes=coalesce(_obj.size::int, size_bytes) WHERE id=_a.id;
  PERFORM public.support_log(_a.ticket_id, _a.hospital_id, _uid, CASE WHEN public.support_is_platform(_uid) THEN 'super_admin' ELSE 'hospital_admin' END, 'attachment_uploaded', NULL, _a.file_name, true, _a.request_key);
  RETURN QUERY SELECT * FROM public.support_ticket_attachments WHERE id=_a.id;
END $$;

CREATE OR REPLACE FUNCTION public.support_log_attachment_access(_attachment_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _a record; _platform boolean;
BEGIN
  SELECT * INTO _a FROM public.support_ticket_attachments WHERE id=_attachment_id AND status='ready';
  _platform := public.support_is_platform(_uid);
  IF _a.id IS NULL OR NOT (_platform OR public.support_is_hospital_admin(_uid, _a.hospital_id)) THEN RAISE EXCEPTION 'Attachment not found' USING ERRCODE='P0002'; END IF;
  PERFORM public.support_log(_a.ticket_id, _a.hospital_id, _uid, CASE WHEN _platform THEN 'super_admin' ELSE 'hospital_admin' END, 'attachment_accessed', NULL, _a.file_name, false, NULL);
  RETURN _a.storage_path;
END $$;

REVOKE ALL ON FUNCTION public.support_register_attachment(uuid,text,text,integer,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_confirm_attachment(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_log_attachment_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_register_attachment(uuid,text,text,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_confirm_attachment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_log_attachment_access(uuid) TO authenticated;

DROP POLICY IF EXISTS support_attach_super_admin_all ON storage.objects;
DROP POLICY IF EXISTS support_attach_hospital_admin_own ON storage.objects;
CREATE POLICY support_attach_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'support-attachments' AND EXISTS (
    SELECT 1 FROM public.support_ticket_attachments a
    WHERE a.storage_path = name AND a.status = 'pending' AND a.uploaded_by = auth.uid()));
CREATE POLICY support_attach_download ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'support-attachments' AND EXISTS (
    SELECT 1 FROM public.support_ticket_attachments a
    WHERE a.storage_path = name AND (
      (a.status = 'ready' AND (public.support_is_platform(auth.uid()) OR public.support_is_hospital_admin(auth.uid(), a.hospital_id)))
      OR (a.status = 'pending' AND a.uploaded_by = auth.uid()))));

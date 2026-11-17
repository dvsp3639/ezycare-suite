
-- Rollback: drizzle/rollbacks/0023_support_attachment_storage_helpers.rollback.sql
CREATE OR REPLACE FUNCTION public.support_can_upload_object(_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.support_ticket_attachments a
    WHERE a.storage_path = _name AND a.status = 'pending' AND a.uploaded_by = auth.uid());
$$;
CREATE OR REPLACE FUNCTION public.support_can_read_object(_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.support_ticket_attachments a
    WHERE a.storage_path = _name AND (
      (a.status = 'ready' AND (public.support_is_platform(auth.uid()) OR public.support_is_hospital_admin(auth.uid(), a.hospital_id)))
      OR (a.status = 'pending' AND a.uploaded_by = auth.uid())));
$$;
REVOKE ALL ON FUNCTION public.support_can_upload_object(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_can_read_object(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_can_upload_object(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_can_read_object(text) TO authenticated;
DROP POLICY IF EXISTS support_attach_upload ON storage.objects;
DROP POLICY IF EXISTS support_attach_download ON storage.objects;
CREATE POLICY support_attach_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'support-attachments' AND public.support_can_upload_object(name));
CREATE POLICY support_attach_download ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'support-attachments' AND public.support_can_read_object(name));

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
  _clean := regexp_replace(coalesce(_file_name,'file'), '[^A-Za-z0-9._-]+', '_', 'g');
  _clean := regexp_replace(_clean, '\.{2,}', '_', 'g');
  _clean := regexp_replace(_clean, '^[._-]+', '', 'g');
  IF _clean = '' THEN _clean := 'file'; END IF;
  _clean := left(_clean, 120);
  INSERT INTO public.support_ticket_attachments(ticket_id, hospital_id, storage_path, file_name, mime_type, size_bytes, uploaded_by, request_key)
  VALUES (_t.id, _t.hospital_id, _t.hospital_id || '/' || _t.id || '/' || gen_random_uuid() || '-' || _clean, _clean, _mime, _size, _uid, _request_key)
  RETURNING id INTO _id;
  RETURN QUERY SELECT * FROM public.support_ticket_attachments WHERE id=_id;
END $$;

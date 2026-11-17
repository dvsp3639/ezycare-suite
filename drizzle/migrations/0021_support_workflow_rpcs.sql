
-- Rollback: drizzle/rollbacks/0021_support_workflow_rpcs.rollback.sql

CREATE OR REPLACE FUNCTION public.support_status_allowed(_from public.ticket_status, _to public.ticket_status) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT (_from::text, _to::text) IN (
    ('open','in_progress'),('open','waiting_customer'),('open','resolved'),
    ('in_progress','waiting_customer'),('in_progress','resolved'),
    ('waiting_customer','in_progress'),('waiting_customer','resolved'),
    ('resolved','closed'),('resolved','in_progress'),
    ('closed','in_progress'));
$$;

CREATE OR REPLACE FUNCTION public.support_log(_ticket_id uuid, _hospital_id uuid, _actor uuid, _role text, _type text, _prev text, _new text, _visible boolean, _req text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.support_ticket_events(ticket_id, hospital_id, actor_user_id, actor_role, event_type, previous_value, new_value, visible_to_hospital, request_id)
  VALUES (_ticket_id, _hospital_id, _actor, _role, _type, _prev, _new, _visible, _req);
END $$;
REVOKE ALL ON FUNCTION public.support_log(uuid, uuid, uuid, text, text, text, text, boolean, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.support_notify_hospital(_ticket_id uuid, _hospital_id uuid, _ticket_no text, _event text, _title text, _key text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_emit(_hospital_id, 'support', _event, _title,
    'Open Support to view ticket ' || _ticket_no || '.', 'notification', 'normal',
    'support_ticket', _ticket_id, '/support', ARRAY['hospital_admin'], NULL, _key, NULL, 'EzyOp Support');
END $$;
REVOKE ALL ON FUNCTION public.support_notify_hospital(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.support_sla_interval(_p public.ticket_priority) RETURNS interval
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _p::text WHEN 'urgent' THEN interval '2 hours' WHEN 'high' THEN interval '8 hours'
                 WHEN 'medium' THEN interval '24 hours' ELSE interval '72 hours' END;
$$;

CREATE OR REPLACE FUNCTION public.support_create_ticket(_hospital_id uuid, _subject text, _description text, _category public.ticket_category, _requested_priority public.ticket_priority, _contact_number text, _request_key text)
RETURNS SETOF public.support_tickets LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _status text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE='42501'; END IF;
  IF NOT public.support_is_hospital_admin(_uid, _hospital_id) THEN
    RAISE EXCEPTION 'Only this hospital''s administrators can raise support tickets' USING ERRCODE='42501';
  END IF;
  IF _request_key IS NULL OR length(_request_key) NOT BETWEEN 8 AND 100 THEN RAISE EXCEPTION 'Invalid request key' USING ERRCODE='22023'; END IF;
  SELECT id INTO _id FROM public.support_tickets WHERE created_by=_uid AND request_key=_request_key;
  IF _id IS NULL THEN
    IF length(btrim(coalesce(_subject,''))) NOT BETWEEN 3 AND 200 THEN RAISE EXCEPTION 'Subject must be 3-200 characters' USING ERRCODE='22023'; END IF;
    IF length(coalesce(_description,'')) > 4000 THEN RAISE EXCEPTION 'Description must be at most 4000 characters' USING ERRCODE='22023'; END IF;
    IF btrim(coalesce(_contact_number,'')) !~ '^[0-9+() -]{6,20}$' THEN RAISE EXCEPTION 'Enter a valid contact number' USING ERRCODE='22023'; END IF;
    INSERT INTO public.support_tickets(hospital_id, created_by, subject, description, category, priority, requested_priority, contact_number, request_key, admin_unread_count)
    VALUES (_hospital_id, _uid, btrim(_subject), NULLIF(btrim(coalesce(_description,'')),''), _category, _requested_priority, _requested_priority, btrim(_contact_number), _request_key, 1)
    ON CONFLICT (created_by, request_key) WHERE request_key IS NOT NULL DO NOTHING
    RETURNING id, status::text INTO _id, _status;
    IF _id IS NOT NULL THEN
      PERFORM public.support_log(_id, _hospital_id, _uid, 'hospital_admin', 'ticket_created', NULL, _status, true, _request_key);
    ELSE
      SELECT id INTO _id FROM public.support_tickets WHERE created_by=_uid AND request_key=_request_key;
    END IF;
  END IF;
  RETURN QUERY SELECT * FROM public.support_tickets WHERE id=_id;
END $$;

CREATE OR REPLACE FUNCTION public.support_post_message(_ticket_id uuid, _body text, _internal boolean, _request_key text)
RETURNS SETOF public.support_ticket_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _t record; _mid uuid; _mat timestamptz;
        _platform boolean; _role text; _new text; _old text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE='42501'; END IF;
  IF _request_key IS NULL OR length(_request_key) NOT BETWEEN 8 AND 100 THEN RAISE EXCEPTION 'Invalid request key' USING ERRCODE='22023'; END IF;
  SELECT id INTO _mid FROM public.support_ticket_messages WHERE sender_id=_uid AND request_key=_request_key;
  IF _mid IS NOT NULL THEN RETURN QUERY SELECT * FROM public.support_ticket_messages WHERE id=_mid; RETURN; END IF;
  SELECT id, hospital_id, ticket_no, status::text AS status INTO _t FROM public.support_tickets WHERE id=_ticket_id FOR UPDATE;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  _platform := public.support_is_platform(_uid);
  IF NOT _platform AND NOT public.support_is_hospital_admin(_uid, _t.hospital_id) THEN
    RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002';
  END IF;
  IF coalesce(_internal,false) AND NOT _platform THEN RAISE EXCEPTION 'Only platform support can add internal notes' USING ERRCODE='42501'; END IF;
  IF length(btrim(coalesce(_body,''))) = 0 THEN RAISE EXCEPTION 'Message cannot be empty' USING ERRCODE='22023'; END IF;
  IF length(_body) > 4000 THEN RAISE EXCEPTION 'Message must be at most 4000 characters' USING ERRCODE='22023'; END IF;
  _role := CASE WHEN _platform THEN 'super_admin' ELSE 'hospital_admin' END;
  INSERT INTO public.support_ticket_messages(ticket_id, sender_id, sender_role, body, internal_note, request_key)
  VALUES (_t.id, _uid, CASE WHEN _platform THEN 'super_admin' ELSE 'hospital' END, btrim(_body), coalesce(_internal,false), _request_key)
  RETURNING id, created_at INTO _mid, _mat;
  IF coalesce(_internal,false) THEN
    PERFORM public.support_log(_t.id, _t.hospital_id, _uid, _role, 'internal_note_added', NULL, NULL, false, _request_key);
  ELSE
    _old := _t.status; _new := _old;
    IF _platform AND _old = 'open' THEN _new := 'in_progress';
    ELSIF NOT _platform AND _old = 'waiting_customer' THEN _new := 'in_progress';
    ELSIF NOT _platform AND _old = 'resolved' THEN _new := 'open';
    END IF;
    PERFORM set_config('app.support_rpc','on',true);
    UPDATE public.support_tickets SET
      last_message_at = _mat,
      first_response_at = CASE WHEN _platform THEN coalesce(first_response_at, _mat) ELSE first_response_at END,
      hospital_unread_count = hospital_unread_count + CASE WHEN _platform THEN 1 ELSE 0 END,
      admin_unread_count = admin_unread_count + CASE WHEN _platform THEN 0 ELSE 1 END,
      status = _new::public.ticket_status,
      resolved_at = CASE WHEN _new = 'open' THEN NULL ELSE resolved_at END
    WHERE id = _t.id;
    PERFORM set_config('app.support_rpc','off',true);
    PERFORM public.support_log(_t.id, _t.hospital_id, _uid, _role, CASE WHEN _platform THEN 'support_reply' ELSE 'hospital_reply' END, NULL, NULL, true, _request_key);
    IF _new <> _old THEN
      PERFORM public.support_log(_t.id, _t.hospital_id, _uid, _role, CASE WHEN _new='open' THEN 'ticket_reopened' ELSE 'status_changed' END, _old, _new, true, _request_key);
    END IF;
    IF _platform THEN
      PERFORM public.support_notify_hospital(_t.id, _t.hospital_id, _t.ticket_no, 'support_reply', 'Support replied to ' || _t.ticket_no, 'support_reply:' || _mid);
    END IF;
  END IF;
  RETURN QUERY SELECT * FROM public.support_ticket_messages WHERE id=_mid;
END $$;

CREATE OR REPLACE FUNCTION public.support_change_status(_ticket_id uuid, _expected public.ticket_status, _new public.ticket_status, _request_key text DEFAULT NULL)
RETURNS SETOF public.support_tickets LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _t record; _type text;
BEGIN
  IF NOT public.support_is_platform(_uid) THEN RAISE EXCEPTION 'Only platform support can change ticket status' USING ERRCODE='42501'; END IF;
  SELECT id, hospital_id, ticket_no, status::text AS status, archived_at INTO _t FROM public.support_tickets WHERE id=_ticket_id FOR UPDATE;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  IF _t.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Archived tickets cannot change status' USING ERRCODE='42501'; END IF;
  IF _t.status <> _expected::text THEN RAISE EXCEPTION 'Ticket status changed to % by someone else; refresh and try again', _t.status USING ERRCODE='40001'; END IF;
  IF NOT public.support_status_allowed(_t.status::public.ticket_status, _new) THEN RAISE EXCEPTION 'Status change % to % is not allowed', _t.status, _new USING ERRCODE='22023'; END IF;
  PERFORM set_config('app.support_rpc','on',true);
  UPDATE public.support_tickets SET status=_new,
    resolved_at = CASE WHEN _new::text='resolved' THEN now() WHEN _new::text IN ('in_progress','open') THEN NULL ELSE resolved_at END,
    closed_at = CASE WHEN _new::text='closed' THEN now() WHEN _t.status='closed' THEN NULL ELSE closed_at END
  WHERE id=_t.id;
  PERFORM set_config('app.support_rpc','off',true);
  _type := CASE WHEN _new::text='resolved' THEN 'ticket_resolved' WHEN _new::text='closed' THEN 'ticket_closed'
                WHEN _t.status IN ('resolved','closed') THEN 'ticket_reopened' ELSE 'status_changed' END;
  PERFORM public.support_log(_t.id, _t.hospital_id, _uid, 'super_admin', _type, _t.status, _new::text, true, _request_key);
  PERFORM public.support_notify_hospital(_t.id, _t.hospital_id, _t.ticket_no, 'support_status', _t.ticket_no || ' is now ' || replace(_new::text,'_',' '), 'support_status:' || _t.id || ':' || _new::text || ':' || extract(epoch from clock_timestamp())::bigint);
  RETURN QUERY SELECT * FROM public.support_tickets WHERE id=_t.id;
END $$;

CREATE OR REPLACE FUNCTION public.support_hospital_reopen(_ticket_id uuid, _expected public.ticket_status)
RETURNS SETOF public.support_tickets LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _t record;
BEGIN
  SELECT id, hospital_id, status::text AS status, archived_at INTO _t FROM public.support_tickets WHERE id=_ticket_id FOR UPDATE;
  IF _t.id IS NULL OR NOT public.support_is_hospital_admin(_uid, _t.hospital_id) THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  IF _t.status <> _expected::text THEN RAISE EXCEPTION 'Ticket status changed to %; refresh and try again', _t.status USING ERRCODE='40001'; END IF;
  IF _t.status <> 'resolved' OR _t.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Only resolved tickets can be reopened by the hospital' USING ERRCODE='22023'; END IF;
  PERFORM set_config('app.support_rpc','on',true);
  UPDATE public.support_tickets SET status='open', resolved_at=NULL, admin_unread_count=admin_unread_count+1 WHERE id=_t.id;
  PERFORM set_config('app.support_rpc','off',true);
  PERFORM public.support_log(_t.id, _t.hospital_id, _uid, 'hospital_admin', 'ticket_reopened', 'resolved', 'open', true, NULL);
  RETURN QUERY SELECT * FROM public.support_tickets WHERE id=_t.id;
END $$;

CREATE OR REPLACE FUNCTION public.support_triage(_ticket_id uuid, _expected_priority public.ticket_priority, _priority public.ticket_priority, _reset_sla boolean DEFAULT true)
RETURNS SETOF public.support_tickets LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _t record;
BEGIN
  IF NOT public.support_is_platform(_uid) THEN RAISE EXCEPTION 'Only platform support can triage tickets' USING ERRCODE='42501'; END IF;
  SELECT id, hospital_id, ticket_no, priority::text AS priority INTO _t FROM public.support_tickets WHERE id=_ticket_id FOR UPDATE;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  IF _t.priority <> _expected_priority::text THEN RAISE EXCEPTION 'Priority changed by someone else; refresh and try again' USING ERRCODE='40001'; END IF;
  PERFORM set_config('app.support_rpc','on',true);
  UPDATE public.support_tickets SET priority=_priority, triaged_at=now(), triaged_by=_uid,
    sla_due_at = CASE WHEN coalesce(_reset_sla,true) THEN created_at + public.support_sla_interval(_priority) ELSE sla_due_at END
  WHERE id=_t.id;
  PERFORM set_config('app.support_rpc','off',true);
  PERFORM public.support_log(_t.id, _t.hospital_id, _uid, 'super_admin', 'priority_changed', _t.priority, _priority::text, true, NULL);
  IF _priority::text <> _t.priority THEN
    PERFORM public.support_notify_hospital(_t.id, _t.hospital_id, _t.ticket_no, 'support_priority', _t.ticket_no || ' priority set to ' || _priority::text, 'support_priority:' || _t.id || ':' || _priority::text || ':' || extract(epoch from clock_timestamp())::bigint);
  END IF;
  RETURN QUERY SELECT * FROM public.support_tickets WHERE id=_t.id;
END $$;

CREATE OR REPLACE FUNCTION public.support_assign(_ticket_id uuid, _assignee uuid)
RETURNS SETOF public.support_tickets LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _t record;
BEGIN
  IF NOT public.support_is_platform(_uid) THEN RAISE EXCEPTION 'Only platform support can assign tickets' USING ERRCODE='42501'; END IF;
  IF _assignee IS NOT NULL AND NOT public.support_is_platform(_assignee) THEN RAISE EXCEPTION 'Tickets can only be assigned to platform support' USING ERRCODE='22023'; END IF;
  SELECT id, hospital_id, assigned_to INTO _t FROM public.support_tickets WHERE id=_ticket_id FOR UPDATE;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  PERFORM set_config('app.support_rpc','on',true);
  UPDATE public.support_tickets SET assigned_to=_assignee WHERE id=_t.id;
  PERFORM set_config('app.support_rpc','off',true);
  PERFORM public.support_log(_t.id, _t.hospital_id, _uid, 'super_admin', 'ticket_assigned', _t.assigned_to::text, _assignee::text, false, NULL);
  RETURN QUERY SELECT * FROM public.support_tickets WHERE id=_t.id;
END $$;

CREATE OR REPLACE FUNCTION public.support_archive(_ticket_id uuid)
RETURNS SETOF public.support_tickets LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _t record;
BEGIN
  IF NOT public.support_is_platform(_uid) THEN RAISE EXCEPTION 'Only platform support can archive tickets' USING ERRCODE='42501'; END IF;
  SELECT id, hospital_id, status::text AS status, archived_at INTO _t FROM public.support_tickets WHERE id=_ticket_id FOR UPDATE;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  IF _t.status <> 'closed' OR _t.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Only closed, unarchived tickets can be archived' USING ERRCODE='22023'; END IF;
  PERFORM set_config('app.support_rpc','on',true);
  UPDATE public.support_tickets SET archived_at=now(), archived_by=_uid WHERE id=_t.id;
  PERFORM set_config('app.support_rpc','off',true);
  PERFORM public.support_log(_t.id, _t.hospital_id, _uid, 'super_admin', 'ticket_archived', NULL, NULL, true, NULL);
  RETURN QUERY SELECT * FROM public.support_tickets WHERE id=_t.id;
END $$;

CREATE OR REPLACE FUNCTION public.support_mark_read(_ticket_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _t record; _platform boolean;
BEGIN
  SELECT id, hospital_id, admin_unread_count, hospital_unread_count, updated_at INTO _t FROM public.support_tickets WHERE id=_ticket_id;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  _platform := public.support_is_platform(_uid);
  IF NOT _platform AND NOT public.support_is_hospital_admin(_uid, _t.hospital_id) THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  IF (_platform AND _t.admin_unread_count = 0) OR (NOT _platform AND _t.hospital_unread_count = 0) THEN RETURN; END IF;
  PERFORM set_config('app.support_rpc','on',true);
  UPDATE public.support_tickets SET
    admin_unread_count = CASE WHEN _platform THEN 0 ELSE admin_unread_count END,
    hospital_unread_count = CASE WHEN _platform THEN hospital_unread_count ELSE 0 END
  WHERE id=_t.id;
  PERFORM set_config('app.support_rpc','off',true);
END $$;

REVOKE ALL ON FUNCTION public.support_create_ticket(uuid,text,text,public.ticket_category,public.ticket_priority,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_post_message(uuid,text,boolean,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_change_status(uuid,public.ticket_status,public.ticket_status,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_hospital_reopen(uuid,public.ticket_status) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_triage(uuid,public.ticket_priority,public.ticket_priority,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_assign(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_archive(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_mark_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_create_ticket(uuid,text,text,public.ticket_category,public.ticket_priority,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_post_message(uuid,text,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_change_status(uuid,public.ticket_status,public.ticket_status,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_hospital_reopen(uuid,public.ticket_status) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_triage(uuid,public.ticket_priority,public.ticket_priority,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_assign(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_archive(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_mark_read(uuid) TO authenticated;

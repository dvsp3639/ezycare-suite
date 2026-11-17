
-- Rollback: drizzle/rollbacks/0020_support_core_security_history_audit.rollback.sql

CREATE OR REPLACE FUNCTION public.support_is_platform(_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_uid AND role='super_admin');
$$;
CREATE OR REPLACE FUNCTION public.support_is_hospital_admin(_uid uuid, _hospital uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND _hospital IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id=_uid AND hospital_id=_hospital AND role='hospital_admin');
$$;
REVOKE ALL ON FUNCTION public.support_is_platform(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.support_is_hospital_admin(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_is_platform(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_is_hospital_admin(uuid, uuid) TO authenticated;

-- Additive columns (historical values untouched; requested_priority backfilled from priority)
ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS requested_priority public.ticket_priority,
  ADD COLUMN IF NOT EXISTS request_key text,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid,
  ADD COLUMN IF NOT EXISTS triaged_at timestamptz,
  ADD COLUMN IF NOT EXISTS triaged_by uuid;
ALTER TABLE public.support_tickets DISABLE TRIGGER trg_support_tickets_updated;
UPDATE public.support_tickets SET requested_priority = priority WHERE requested_priority IS NULL;
ALTER TABLE public.support_tickets ENABLE TRIGGER trg_support_tickets_updated;
COMMENT ON COLUMN public.support_tickets.priority IS 'Confirmed operational priority (platform triage). Hospital input lives in requested_priority.';
ALTER TABLE public.support_ticket_messages ADD COLUMN IF NOT EXISTS request_key text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_support_tickets_request_key ON public.support_tickets(created_by, request_key) WHERE request_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_support_msgs_request_key ON public.support_ticket_messages(sender_id, request_key) WHERE request_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tickets_hospital_last ON public.support_tickets(hospital_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_tickets_last ON public.support_tickets(last_message_at DESC);

-- SUP-03: no cascading deletion of support history
ALTER TABLE public.support_tickets DROP CONSTRAINT support_tickets_hospital_id_fkey;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_hospital_id_fkey FOREIGN KEY (hospital_id) REFERENCES public.hospitals(id) ON DELETE RESTRICT;
ALTER TABLE public.support_ticket_messages DROP CONSTRAINT support_ticket_messages_ticket_id_fkey;
ALTER TABLE public.support_ticket_messages ADD CONSTRAINT support_ticket_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.support_tickets(id) ON DELETE RESTRICT;

-- SUP-04: append-only events
CREATE TABLE public.support_ticket_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE RESTRICT,
  hospital_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('hospital_admin','super_admin','system')),
  event_type text NOT NULL,
  previous_value text,
  new_value text,
  visible_to_hospital boolean NOT NULL DEFAULT true,
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_support_events_ticket ON public.support_ticket_events(ticket_id, created_at);
GRANT SELECT ON public.support_ticket_events TO authenticated;
GRANT ALL ON public.support_ticket_events TO service_role;
ALTER TABLE public.support_ticket_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_events_read ON public.support_ticket_events FOR SELECT TO authenticated
  USING (public.support_is_platform(auth.uid()) OR (visible_to_hospital AND public.support_is_hospital_admin(auth.uid(), hospital_id)));

-- SUP-01/02: replace all policies; writes only through SECURITY DEFINER functions
DROP POLICY IF EXISTS super_admin_all_tickets ON public.support_tickets;
DROP POLICY IF EXISTS hospital_read_own_tickets ON public.support_tickets;
DROP POLICY IF EXISTS hospital_admin_create_tickets ON public.support_tickets;
DROP POLICY IF EXISTS hospital_admin_update_own_tickets ON public.support_tickets;
DROP POLICY IF EXISTS super_admin_all_ticket_msgs ON public.support_ticket_messages;
DROP POLICY IF EXISTS hospital_read_own_ticket_msgs ON public.support_ticket_messages;
DROP POLICY IF EXISTS hospital_reply_own_ticket_msgs ON public.support_ticket_messages;
DROP POLICY IF EXISTS hospital_no_update_ticket_msgs ON public.support_ticket_messages;
DROP POLICY IF EXISTS hospital_no_delete_ticket_msgs ON public.support_ticket_messages;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.support_tickets FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.support_ticket_messages FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.support_ticket_events FROM authenticated, anon;
REVOKE ALL ON public.support_tickets, public.support_ticket_messages, public.support_ticket_events FROM anon;
GRANT SELECT ON public.support_tickets, public.support_ticket_messages TO authenticated;

CREATE POLICY support_tickets_read ON public.support_tickets FOR SELECT TO authenticated
  USING (public.support_is_platform(auth.uid()) OR public.support_is_hospital_admin(auth.uid(), hospital_id));
CREATE POLICY support_msgs_read ON public.support_ticket_messages FOR SELECT TO authenticated
  USING (public.support_is_platform(auth.uid()) OR (internal_note = false AND EXISTS (
    SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND public.support_is_hospital_admin(auth.uid(), t.hospital_id))));

-- Guards: system fields, deletes, closed replies, immutable history
CREATE OR REPLACE FUNCTION public.support_ticket_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Support tickets cannot be deleted; close or archive instead' USING ERRCODE='42501';
  END IF;
  IF NEW.id <> OLD.id OR NEW.ticket_no <> OLD.ticket_no OR NEW.created_by <> OLD.created_by
     OR NEW.hospital_id <> OLD.hospital_id OR NEW.created_at <> OLD.created_at
     OR NEW.requested_priority IS DISTINCT FROM OLD.requested_priority
     OR NEW.request_key IS DISTINCT FROM OLD.request_key THEN
    RAISE EXCEPTION 'Immutable support ticket fields cannot be changed' USING ERRCODE='42501';
  END IF;
  IF coalesce(current_setting('app.support_rpc', true),'') <> 'on' AND current_user NOT IN ('postgres','supabase_admin','service_role') THEN
    RAISE EXCEPTION 'Support tickets can only be changed through support actions' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_support_ticket_guard BEFORE UPDATE OR DELETE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.support_ticket_guard();

CREATE OR REPLACE FUNCTION public.support_immutable_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% records are append-only', TG_TABLE_NAME USING ERRCODE='42501';
END $$;
CREATE TRIGGER trg_support_msgs_immutable BEFORE UPDATE OR DELETE ON public.support_ticket_messages
  FOR EACH ROW EXECUTE FUNCTION public.support_immutable_guard();
CREATE TRIGGER trg_support_events_immutable BEFORE UPDATE OR DELETE ON public.support_ticket_events
  FOR EACH ROW EXECUTE FUNCTION public.support_immutable_guard();

CREATE OR REPLACE FUNCTION public.support_message_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _s public.ticket_status; _arch timestamptz;
BEGIN
  SELECT status, archived_at INTO _s, _arch FROM public.support_tickets WHERE id = NEW.ticket_id;
  IF _s IS NULL THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE='P0002'; END IF;
  IF _s = 'closed' OR _arch IS NOT NULL THEN
    RAISE EXCEPTION 'Closed or archived tickets cannot receive replies' USING ERRCODE='42501';
  END IF;
  IF length(btrim(NEW.body)) = 0 THEN RAISE EXCEPTION 'Message cannot be empty' USING ERRCODE='22023'; END IF;
  IF NEW.sender_role NOT IN ('hospital','super_admin') THEN RAISE EXCEPTION 'Invalid sender role' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_support_msg_guard BEFORE INSERT ON public.support_ticket_messages
  FOR EACH ROW EXECUTE FUNCTION public.support_message_guard();

-- The old message trigger updated tickets under caller RLS; status/counter changes now live in support_post_message
DROP TRIGGER IF EXISTS trg_ticket_msg_after_insert ON public.support_ticket_messages;
COMMENT ON FUNCTION public.on_ticket_message_insert() IS 'DEPRECATED: replaced by support_post_message';

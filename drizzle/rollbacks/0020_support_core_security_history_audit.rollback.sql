-- Rollback for 0020_support_core_security_history_audit. Apply after 0021 rollback.
-- WARNING: restores the pre-remediation (insecure) policies and cascades. Added columns and the
-- event history are kept (renamed) so no support history is lost.
BEGIN;
DROP TRIGGER IF EXISTS trg_support_msg_guard ON public.support_ticket_messages;
DROP TRIGGER IF EXISTS trg_support_msgs_immutable ON public.support_ticket_messages;
DROP TRIGGER IF EXISTS trg_support_events_immutable ON public.support_ticket_events;
DROP TRIGGER IF EXISTS trg_support_ticket_guard ON public.support_tickets;
DROP FUNCTION IF EXISTS public.support_message_guard();
DROP FUNCTION IF EXISTS public.support_ticket_guard();
CREATE TRIGGER trg_ticket_msg_after_insert AFTER INSERT ON public.support_ticket_messages
  FOR EACH ROW EXECUTE FUNCTION public.on_ticket_message_insert();
DROP POLICY IF EXISTS support_tickets_read ON public.support_tickets;
DROP POLICY IF EXISTS support_msgs_read ON public.support_ticket_messages;
GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO authenticated;
GRANT SELECT, INSERT ON public.support_ticket_messages TO authenticated;
CREATE POLICY super_admin_all_tickets ON public.support_tickets FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));
CREATE POLICY hospital_read_own_tickets ON public.support_tickets FOR SELECT TO authenticated USING (hospital_id = public.get_user_hospital_id(auth.uid()));
CREATE POLICY hospital_admin_create_tickets ON public.support_tickets FOR INSERT TO authenticated WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()) AND public.has_role(auth.uid(),'hospital_admin') AND created_by = auth.uid());
CREATE POLICY hospital_admin_update_own_tickets ON public.support_tickets FOR UPDATE TO authenticated USING (hospital_id = public.get_user_hospital_id(auth.uid()) AND public.has_role(auth.uid(),'hospital_admin')) WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()) AND public.has_role(auth.uid(),'hospital_admin'));
CREATE POLICY super_admin_all_ticket_msgs ON public.support_ticket_messages FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));
CREATE POLICY hospital_read_own_ticket_msgs ON public.support_ticket_messages FOR SELECT TO authenticated USING (internal_note = false AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.hospital_id = public.get_user_hospital_id(auth.uid())));
CREATE POLICY hospital_reply_own_ticket_msgs ON public.support_ticket_messages FOR INSERT TO authenticated WITH CHECK (internal_note = false AND sender_role = 'hospital' AND sender_id = auth.uid() AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.hospital_id = public.get_user_hospital_id(auth.uid())));
CREATE POLICY hospital_no_update_ticket_msgs ON public.support_ticket_messages AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));
CREATE POLICY hospital_no_delete_ticket_msgs ON public.support_ticket_messages AS RESTRICTIVE FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'super_admin'));
ALTER TABLE public.support_ticket_messages DROP CONSTRAINT support_ticket_messages_ticket_id_fkey;
ALTER TABLE public.support_ticket_messages ADD CONSTRAINT support_ticket_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.support_tickets(id) ON DELETE CASCADE;
ALTER TABLE public.support_tickets DROP CONSTRAINT support_tickets_hospital_id_fkey;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_hospital_id_fkey FOREIGN KEY (hospital_id) REFERENCES public.hospitals(id) ON DELETE CASCADE;
DROP POLICY IF EXISTS support_events_read ON public.support_ticket_events;
ALTER TABLE public.support_ticket_events RENAME TO support_ticket_events_rolled_back;
DROP FUNCTION IF EXISTS public.support_is_hospital_admin(uuid,uuid);
DROP FUNCTION IF EXISTS public.support_is_platform(uuid);
-- Columns requested_priority, request_key, archived_*, triaged_* are left in place (harmless, preserve data).
COMMIT;

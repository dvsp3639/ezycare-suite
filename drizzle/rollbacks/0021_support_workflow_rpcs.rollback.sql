-- Rollback for 0021_support_workflow_rpcs. Apply only after 0022 rollback. Data is untouched.
BEGIN;
DROP FUNCTION IF EXISTS public.support_mark_read(uuid);
DROP FUNCTION IF EXISTS public.support_archive(uuid);
DROP FUNCTION IF EXISTS public.support_assign(uuid,uuid);
DROP FUNCTION IF EXISTS public.support_triage(uuid,public.ticket_priority,public.ticket_priority,boolean);
DROP FUNCTION IF EXISTS public.support_hospital_reopen(uuid,public.ticket_status);
DROP FUNCTION IF EXISTS public.support_change_status(uuid,public.ticket_status,public.ticket_status,text);
DROP FUNCTION IF EXISTS public.support_post_message(uuid,text,boolean,text);
DROP FUNCTION IF EXISTS public.support_create_ticket(uuid,text,text,public.ticket_category,public.ticket_priority,text,text);
DROP FUNCTION IF EXISTS public.support_sla_interval(public.ticket_priority);
DROP FUNCTION IF EXISTS public.support_notify_hospital(uuid,uuid,text,text,text,text);
DROP FUNCTION IF EXISTS public.support_log(uuid,uuid,uuid,text,text,text,text,boolean,text);
DROP FUNCTION IF EXISTS public.support_status_allowed(public.ticket_status,public.ticket_status);
COMMIT;

import { toSafeSearchTerm } from "@/lib/searchText";
import { supabase } from "@/integrations/supabase/client";
import { SUPPORT_LIMITS, newRequestKey, type TicketPriority, type TicketStatus } from "./rules";

const db = supabase as any;

export interface Ticket {
  id: string; ticket_no: string; subject: string; description: string | null;
  status: TicketStatus; priority: TicketPriority; requested_priority: TicketPriority | null; category: string;
  hospital_id: string; created_by: string; created_at: string; last_message_at: string;
  sla_due_at: string | null; first_response_at: string | null; resolved_at: string | null; closed_at: string | null;
  assigned_to: string | null; contact_number: string | null; archived_at: string | null;
  hospital_unread_count: number; admin_unread_count: number;
}
export interface Message { id: string; ticket_id: string; sender_id: string; sender_role: string; body: string; internal_note: boolean; created_at: string; }
export interface Attachment { id: string; ticket_id: string; file_name: string; mime_type: string; size_bytes: number; created_at: string; uploaded_by: string; }

const TICKET_COLS = "id,ticket_no,subject,description,status,priority,requested_priority,category,hospital_id,created_by,created_at,last_message_at,sla_due_at,first_response_at,resolved_at,closed_at,assigned_to,contact_number,archived_at,hospital_unread_count,admin_unread_count";

export interface TicketFilters {
  status?: string; priority?: string; category?: string; hospitalId?: string; assigned?: "me" | "unassigned" | "";
  search?: string; from?: string; to?: string; includeArchived?: boolean; page: number; userId?: string;
}

function fail(error: any): never {
  throw new Error(error?.message || "Request failed");
}

export async function listTickets(f: TicketFilters): Promise<{ rows: Ticket[]; total: number }> {
  const start = f.page * SUPPORT_LIMITS.pageSize;
  let q = db.from("support_tickets").select(TICKET_COLS, { count: "exact" })
    .order("last_message_at", { ascending: false }).order("id").range(start, start + SUPPORT_LIMITS.pageSize - 1);
  if (f.status) q = q.eq("status", f.status);
  if (f.priority) q = q.eq("priority", f.priority);
  if (f.category) q = q.eq("category", f.category);
  if (f.hospitalId) q = q.eq("hospital_id", f.hospitalId);
  if (f.assigned === "me" && f.userId) q = q.eq("assigned_to", f.userId);
  if (f.assigned === "unassigned") q = q.is("assigned_to", null);
  if (!f.includeArchived) q = q.is("archived_at", null);
  if (f.from) q = q.gte("created_at", `${f.from}T00:00:00+05:30`);
  if (f.to) q = q.lt("created_at", new Date(new Date(`${f.to}T00:00:00+05:30`).getTime() + 86400000).toISOString());
  const s = toSafeSearchTerm(f.search);
  if (s) q = q.or(`ticket_no.ilike.%${s}%,subject.ilike.%${s}%`);
  const { data, error, count } = await q;
  if (error) fail(error);
  return { rows: data ?? [], total: count ?? 0 };
}

export async function getTicket(id: string): Promise<Ticket | null> {
  const { data, error } = await db.from("support_tickets").select(TICKET_COLS).eq("id", id).maybeSingle();
  if (error) fail(error);
  return data;
}

/** Newest page of messages, returned oldest-first. `before` loads older pages. */
export async function listMessages(ticketId: string, before?: string): Promise<{ rows: Message[]; hasMore: boolean }> {
  let q = db.from("support_ticket_messages").select("id,ticket_id,sender_id,sender_role,body,internal_note,created_at")
    .eq("ticket_id", ticketId).order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(SUPPORT_LIMITS.messagePageSize + 1);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) fail(error);
  const rows: Message[] = data ?? [];
  const hasMore = rows.length > SUPPORT_LIMITS.messagePageSize;
  return { rows: rows.slice(0, SUPPORT_LIMITS.messagePageSize).reverse(), hasMore };
}

export async function listAttachments(ticketId: string): Promise<Attachment[]> {
  const { data, error } = await db.from("support_ticket_attachments").select("id,ticket_id,file_name,mime_type,size_bytes,created_at,uploaded_by").eq("ticket_id", ticketId).order("created_at");
  if (error) fail(error);
  return data ?? [];
}

async function one<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) fail(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error("The server did not confirm the change");
  return row as T;
}

export const createTicket = (a: { hospitalId: string; subject: string; description: string; category: string; requestedPriority: string; contactNumber: string; requestKey: string }) =>
  one<Ticket>("support_create_ticket", { _hospital_id: a.hospitalId, _subject: a.subject, _description: a.description, _category: a.category, _requested_priority: a.requestedPriority, _contact_number: a.contactNumber, _request_key: a.requestKey });

export const postMessage = (ticketId: string, body: string, internal: boolean, requestKey: string) =>
  one<Message>("support_post_message", { _ticket_id: ticketId, _body: body, _internal: internal, _request_key: requestKey });

export const changeStatus = (ticketId: string, expected: TicketStatus, next: TicketStatus) =>
  one<Ticket>("support_change_status", { _ticket_id: ticketId, _expected: expected, _new: next, _request_key: newRequestKey() });

export const hospitalReopen = (ticketId: string, expected: TicketStatus) =>
  one<Ticket>("support_hospital_reopen", { _ticket_id: ticketId, _expected: expected });

export const triage = (ticketId: string, expected: TicketPriority, priority: TicketPriority) =>
  one<Ticket>("support_triage", { _ticket_id: ticketId, _expected_priority: expected, _priority: priority, _reset_sla: true });

export const assign = (ticketId: string, assignee: string | null) => one<Ticket>("support_assign", { _ticket_id: ticketId, _assignee: assignee });
export const archive = (ticketId: string) => one<Ticket>("support_archive", { _ticket_id: ticketId });

export async function markRead(ticketId: string): Promise<void> {
  const { error } = await db.rpc("support_mark_read", { _ticket_id: ticketId });
  if (error) fail(error);
}

export async function uploadAttachment(ticketId: string, file: File, requestKey: string): Promise<Attachment> {
  const reg = await one<Attachment & { storage_path: string }>("support_register_attachment", { _ticket_id: ticketId, _file_name: file.name, _mime: file.type, _size: file.size, _request_key: requestKey });
  const { error } = await supabase.storage.from("support-attachments").upload(reg.storage_path, file, { contentType: file.type, upsert: false });
  if (error && !/exists/i.test(error.message)) fail(error);
  return one<Attachment>("support_confirm_attachment", { _attachment_id: reg.id });
}

export async function openAttachment(id: string): Promise<string> {
  const { data: path, error } = await db.rpc("support_log_attachment_access", { _attachment_id: id });
  if (error) fail(error);
  const { data, error: e2 } = await supabase.storage.from("support-attachments").createSignedUrl(path, SUPPORT_LIMITS.signedUrlSeconds);
  if (e2 || !data?.signedUrl) fail(e2);
  return data.signedUrl;
}

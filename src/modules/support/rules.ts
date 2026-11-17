// Client-side mirrors of server rules. The database functions are authoritative.
export const SUPPORT_LIMITS = {
  subjectMin: 3,
  subjectMax: 200,
  descriptionMax: 4000,
  messageMax: 4000,
  attachmentMaxBytes: 10 * 1024 * 1024,
  attachmentsPerTicket: 5,
  pageSize: 25,
  messagePageSize: 50,
  pollMs: 15000,
  signedUrlSeconds: 60,
} as const;

export const ALLOWED_ATTACHMENT_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "text/plain"] as const;

export type TicketStatus = "open" | "in_progress" | "waiting_customer" | "resolved" | "closed";
export type TicketPriority = "low" | "medium" | "high" | "urgent";
export const STATUSES: TicketStatus[] = ["open", "in_progress", "waiting_customer", "resolved", "closed"];
export const PRIORITIES: TicketPriority[] = ["low", "medium", "high", "urgent"];
export const CATEGORIES = ["bug", "feature", "billing", "ai", "training", "other"] as const;

const TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  open: ["in_progress", "waiting_customer", "resolved"],
  in_progress: ["waiting_customer", "resolved"],
  waiting_customer: ["in_progress", "resolved"],
  resolved: ["closed", "in_progress"],
  closed: ["in_progress"],
};

export function allowedNextStatuses(from: TicketStatus): TicketStatus[] {
  return TRANSITIONS[from] ?? [];
}

export function canReply(status: TicketStatus, archivedAt?: string | null): boolean {
  return status !== "closed" && !archivedAt;
}

export function validateTicketForm(f: { subject: string; description: string; contactNumber: string }): string | null {
  const s = f.subject.trim();
  if (s.length < SUPPORT_LIMITS.subjectMin || s.length > SUPPORT_LIMITS.subjectMax) return `Subject must be ${SUPPORT_LIMITS.subjectMin}-${SUPPORT_LIMITS.subjectMax} characters`;
  if (f.description.length > SUPPORT_LIMITS.descriptionMax) return `Description must be at most ${SUPPORT_LIMITS.descriptionMax} characters`;
  if (!/^[0-9+() -]{6,20}$/.test(f.contactNumber.trim())) return "Enter a valid contact number";
  return null;
}

export function validateAttachment(file: { size: number; type: string }, existing: number): string | null {
  if (existing >= SUPPORT_LIMITS.attachmentsPerTicket) return `A ticket can have at most ${SUPPORT_LIMITS.attachmentsPerTicket} attachments`;
  if (!(ALLOWED_ATTACHMENT_TYPES as readonly string[]).includes(file.type)) return "Only PDF, PNG, JPEG, WebP or text files are allowed";
  if (file.size <= 0 || file.size > SUPPORT_LIMITS.attachmentMaxBytes) return "Files must be at most 10 MB";
  return null;
}

export type SlaState = "met" | "breached" | "due" | "none";
export function slaState(t: { sla_due_at?: string | null; first_response_at?: string | null }, now = Date.now()): SlaState {
  if (!t.sla_due_at) return "none";
  const due = new Date(t.sla_due_at).getTime();
  if (t.first_response_at) return new Date(t.first_response_at).getTime() <= due ? "met" : "breached";
  return now > due ? "breached" : "due";
}

export function newRequestKey(): string {
  return `rk-${crypto.randomUUID()}`;
}

export const PATIENT_DATA_WARNING =
  "Do not upload patient records, prescriptions, medical reports or personally identifiable health information unless specifically requested through an approved secure workflow.";

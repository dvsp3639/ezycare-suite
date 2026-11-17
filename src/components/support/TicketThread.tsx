import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Send, Lock, ArrowLeft, Paperclip, RefreshCw, AlertTriangle, FileText } from "lucide-react";
import { toast } from "sonner";
import { istDisplayDateTime } from "@/lib/datetime";
import * as api from "@/modules/support/api";
import type { Ticket, Message, Attachment } from "@/modules/support/api";
import { allowedNextStatuses, canReply, newRequestKey, PRIORITIES, slaState, SUPPORT_LIMITS, validateAttachment, PATIENT_DATA_WARNING, type TicketPriority, type TicketStatus } from "@/modules/support/rules";

const label = (s: string) => s.replace(/_/g, " ");

export function TicketThread({ ticketId, platform, onBack, onChanged }: { ticketId: string; platform: boolean; onBack?: () => void; onChanged?: () => void }) {
  const { user } = useAuth();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const sendKey = useRef<string>(newRequestKey());
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const refresh = useCallback(async (initial = false) => {
    const my = ++seq.current;
    if (initial) setLoading(true);
    try {
      const [t, m, a] = await Promise.all([api.getTicket(ticketId), api.listMessages(ticketId), api.listAttachments(ticketId)]);
      if (my !== seq.current) return;
      if (!t) { setError("Ticket not found or you no longer have access"); return; }
      setTicket(t);
      setMessages((prev) => {
        // Keep already-loaded older pages; merge the newest page.
        const ids = new Set(m.rows.map((x) => x.id));
        const older = prev.filter((x) => !ids.has(x.id) && m.rows.length > 0 && x.created_at < m.rows[0].created_at);
        return [...older, ...m.rows];
      });
      if (initial) setHasMore(m.hasMore);
      setAttachments(a);
      setError(null);
      const unread = platform ? t.admin_unread_count : t.hospital_unread_count;
      if (unread > 0) api.markRead(ticketId).then(() => onChanged?.()).catch(() => undefined);
    } catch (e: any) {
      if (my === seq.current) setError(e.message);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [ticketId, platform, onChanged]);

  useEffect(() => {
    setTicket(null); setMessages([]); setAttachments([]); setBody(""); setInternal(false);
    sendKey.current = newRequestKey(); atBottom.current = true;
    refresh(true);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, SUPPORT_LIMITS.pollMs);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", onFocus); seq.current++; };
  }, [ticketId, refresh]);

  useEffect(() => {
    if (atBottom.current) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages.length]);

  const loadOlder = async () => {
    if (!messages[0]) return;
    try {
      const m = await api.listMessages(ticketId, messages[0].created_at);
      atBottom.current = false;
      setMessages((prev) => [...m.rows, ...prev]);
      setHasMore(m.hasMore);
    } catch (e: any) { toast.error(`Could not load older messages: ${e.message}`); }
  };

  const send = async () => {
    if (!body.trim() || sending) return;
    setSending(true);
    try {
      await api.postMessage(ticketId, body, platform && internal, sendKey.current);
      setBody(""); setInternal(false); sendKey.current = newRequestKey(); atBottom.current = true;
      await refresh(); onChanged?.();
    } catch (e: any) {
      toast.error(`Message not sent: ${e.message}`);  // key kept so a retry cannot duplicate
    } finally { setSending(false); }
  };

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); toast.success(ok); }
    catch (e: any) { toast.error(e.message); }
    finally { setBusy(false); await refresh(); onChanged?.(); }
  };

  const onFile = async (file?: File) => {
    if (!file || !ticket) return;
    const err = validateAttachment(file, attachments.length);
    if (err) { toast.error(err); return; }
    setUploading(true);
    try { await api.uploadAttachment(ticket.id, file, newRequestKey()); toast.success("File attached"); await refresh(); }
    catch (e: any) { toast.error(`Upload failed: ${e.message}`); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const openFile = async (a: Attachment) => {
    try { window.open(await api.openAttachment(a.id), "_blank", "noopener"); }
    catch (e: any) { toast.error(`Could not open file: ${e.message}`); }
  };

  if (loading && !ticket) return <div className="flex-1 flex items-center justify-center p-8"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (!ticket) return (
    <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center" role="alert">
      {onBack && <Button variant="ghost" size="sm" onClick={onBack} className="self-start"><ArrowLeft className="h-4 w-4 mr-1" />Back to tickets</Button>}
      <AlertTriangle className="h-5 w-5 text-destructive" />
      <p className="text-sm">{error ?? "Ticket unavailable"}</p>
      <Button size="sm" variant="outline" onClick={() => refresh(true)}><RefreshCw className="h-4 w-4 mr-1" />Retry</Button>
    </div>
  );

  const replyOpen = canReply(ticket.status, ticket.archived_at);
  const sla = slaState(ticket);
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="border-b border-border p-3 md:p-4 space-y-2">
        {onBack && <Button variant="ghost" size="sm" onClick={onBack} className="lg:hidden -ml-2"><ArrowLeft className="h-4 w-4 mr-1" />Back to tickets</Button>}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{ticket.ticket_no} · opened {istDisplayDateTime(ticket.created_at)}</p>
            <h3 className="font-semibold break-words">{ticket.subject}</h3>
            <div className="flex gap-1 mt-1 flex-wrap">
              <Badge>{label(ticket.status)}</Badge>
              <Badge variant="outline">priority: {ticket.priority}</Badge>
              {ticket.requested_priority && ticket.requested_priority !== ticket.priority && <Badge variant="outline">requested: {ticket.requested_priority}</Badge>}
              <Badge variant="outline">{ticket.category}</Badge>
              {ticket.archived_at && <Badge variant="secondary">archived</Badge>}
              {sla !== "none" && <Badge variant={sla === "breached" ? "destructive" : "secondary"}>SLA {sla}{ticket.sla_due_at ? ` · due ${istDisplayDateTime(ticket.sla_due_at)}` : ""}</Badge>}
            </div>
            {ticket.contact_number && <p className="text-xs text-muted-foreground mt-2">Contact: <a href={`tel:${ticket.contact_number}`} className="font-medium text-primary hover:underline">{ticket.contact_number}</a></p>}
          </div>
          <div className="flex flex-wrap gap-1 items-center">
            {platform && !ticket.archived_at && (
              <>
                <Select value="" onValueChange={(v) => run(() => api.changeStatus(ticket.id, ticket.status, v as TicketStatus), `Ticket moved to ${label(v)}`)}>
                  <SelectTrigger className="h-8 w-[150px]" aria-label="Change status" disabled={busy}><SelectValue placeholder="Change status" /></SelectTrigger>
                  <SelectContent>{allowedNextStatuses(ticket.status).map((s) => <SelectItem key={s} value={s}>{label(s)}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={ticket.priority} onValueChange={(v) => v !== ticket.priority && run(() => api.triage(ticket.id, ticket.priority, v as TicketPriority), `Priority set to ${v}`)}>
                  <SelectTrigger className="h-8 w-[120px]" aria-label="Confirmed priority" disabled={busy}><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
                {ticket.assigned_to !== user?.id
                  ? <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api.assign(ticket.id, user!.id), "Assigned to you")}>Assign to me</Button>
                  : <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api.assign(ticket.id, null), "Unassigned")}>Unassign</Button>}
                {ticket.status === "closed" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api.archive(ticket.id), "Ticket archived")}>Archive</Button>}
              </>
            )}
            {!platform && ticket.status === "resolved" && !ticket.archived_at && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api.hospitalReopen(ticket.id, ticket.status), "Ticket reopened")}>Reopen</Button>
            )}
          </div>
        </div>
        {error && <p className="text-xs text-destructive" role="alert">Refresh failed: {error}. Showing the last loaded data.</p>}
      </div>

      <div ref={scrollRef} onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
        className="flex-1 overflow-y-auto p-3 md:p-4 space-y-3 bg-muted/20 min-h-[240px]">
        {hasMore && <div className="text-center"><Button size="sm" variant="ghost" onClick={loadOlder}>Load older messages</Button></div>}
        {ticket.description && <div className="rounded-lg bg-card border border-border p-3 text-sm whitespace-pre-wrap break-words">{ticket.description}</div>}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachments.map((a) => (
              <Button key={a.id} size="sm" variant="outline" onClick={() => openFile(a)} className="max-w-full">
                <FileText className="h-4 w-4 mr-1 shrink-0" /><span className="truncate">{a.file_name}</span>
              </Button>
            ))}
          </div>
        )}
        {messages.length === 0 ? <p className="text-center text-xs text-muted-foreground">No replies yet</p> : messages.map((m) => {
          const mine = m.sender_id === user?.id;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-lg p-3 text-sm ${m.internal_note ? "bg-warning/10 border border-warning/40" : mine ? "bg-primary text-primary-foreground" : "bg-card border border-border"}`}>
                <div className="flex items-center gap-1 text-[10px] opacity-70 mb-1">
                  {m.internal_note && <Lock className="h-3 w-3" />}
                  <span>{mine ? "You" : m.sender_role === "super_admin" ? "EzyOp Support" : "Hospital admin"}{m.internal_note ? " · internal note" : ""}</span>
                  <span>· {istDisplayDateTime(m.created_at)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
              </div>
            </div>
          );
        })}
      </div>

      {replyOpen ? (
        <div className="border-t border-border p-3 space-y-2 bg-background">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={SUPPORT_LIMITS.messageMax} placeholder="Type your reply…" aria-label="Reply" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              {platform && (
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox checked={internal} onCheckedChange={(v) => setInternal(!!v)} />Internal note (hidden from hospital)
                </label>
              )}
              <input ref={fileRef} type="file" className="hidden" accept="application/pdf,image/png,image/jpeg,image/webp,text/plain" onChange={(e) => onFile(e.target.files?.[0])} />
              <Button size="sm" variant="ghost" disabled={uploading || attachments.length >= SUPPORT_LIMITS.attachmentsPerTicket} onClick={() => fileRef.current?.click()} title={PATIENT_DATA_WARNING}>
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}<span className="ml-1">Attach ({attachments.length}/{SUPPORT_LIMITS.attachmentsPerTicket})</span>
              </Button>
            </div>
            <Button size="sm" onClick={send} disabled={sending || !body.trim()}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}<span className="ml-1">Send</span>
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">{PATIENT_DATA_WARNING}</p>
        </div>
      ) : (
        <p className="border-t border-border p-3 text-xs text-muted-foreground text-center">
          This ticket is {ticket.archived_at ? "archived" : "closed"} and cannot receive replies.{!platform && " Raise a new ticket if you still need help."}
        </p>
      )}
    </div>
  );
}

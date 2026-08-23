/**
 * Centralized Notification & Approval Engine.
 *
 * Modules NEVER build their own notification system — they either rely on the
 * database triggers that already emit events, or call `notificationService.emit()`
 * for a new event type. Notifications are best-effort: any failure here must never
 * break the underlying business workflow.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type NotificationLevel = "notification" | "alert" | "approval";
export type NotificationPriority = "low" | "normal" | "high" | "critical";
export type ApprovalStatus = "none" | "pending" | "approved" | "rejected";

export interface AppNotification {
  id: string;
  level: NotificationLevel;
  priority: NotificationPriority;
  module: string;
  eventType: string;
  title: string;
  message: string;
  recordType: string | null;
  recordId: string | null;
  route: string | null;
  status: ApprovalStatus;
  requestedByName: string;
  resolvedByName: string;
  resolvedAt: string | null;
  resolutionNote: string;
  createdAt: string;
  read: boolean;
}

function mapRow(r: any, readIds: Set<string>): AppNotification {
  return {
    id: r.id,
    level: (r.level || "notification") as NotificationLevel,
    priority: (r.priority || "normal") as NotificationPriority,
    module: r.module || "",
    eventType: r.event_type || "",
    title: r.title || "",
    message: r.message || "",
    recordType: r.record_type ?? null,
    recordId: r.record_id ?? null,
    route: r.route ?? null,
    status: (r.status || "none") as ApprovalStatus,
    requestedByName: r.requested_by_name || "",
    resolvedByName: r.resolved_by_name || "",
    resolvedAt: r.resolved_at ?? null,
    resolutionNote: r.resolution_note || "",
    createdAt: r.created_at,
    read: readIds.has(r.id),
  };
}

export interface EmitInput {
  hospitalId: string;
  module: string;
  eventType: string;
  title: string;
  message?: string;
  level?: NotificationLevel;
  priority?: NotificationPriority;
  recordType?: string;
  recordId?: string;
  route?: string;
  targetRoles?: string[];
  targetUserId?: string;
  dedupeKey?: string;
}

export const notificationService = {
  async list(limit = 150): Promise<AppNotification[]> {
    const [{ data, error }, reads] = await Promise.all([
      supabase
        .from("notifications" as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit),
      supabase.from("notification_reads" as any).select("notification_id"),
    ]);
    if (error) throw error;
    const readIds = new Set<string>(((reads.data as any[]) || []).map((r) => r.notification_id));
    return ((data as any[]) || []).map((r) => mapRow(r, readIds));
  },

  async markRead(ids: string[]) {
    if (!ids.length) return;
    const { error } = await supabase.rpc("notification_mark_read" as any, { _ids: ids });
    if (error) throw error;
  },

  async resolve(id: string, approve: boolean, note?: string) {
    const { data, error } = await supabase.rpc("notification_resolve" as any, {
      _id: id,
      _approve: approve,
      _note: note || "",
    });
    if (error) throw error;
    return data;
  },

  /** Fire-and-forget event emitter for modules that have no DB trigger. */
  async emit(input: EmitInput): Promise<string | null> {
    try {
      const { data } = await supabase.rpc("notify_emit" as any, {
        _hospital_id: input.hospitalId,
        _module: input.module,
        _event_type: input.eventType,
        _title: input.title,
        _message: input.message || "",
        _level: input.level || "notification",
        _priority: input.priority || "normal",
        _record_type: input.recordType || null,
        _record_id: input.recordId || null,
        _route: input.route || null,
        _target_roles: input.targetRoles || [],
        _target_user_id: input.targetUserId || null,
        _dedupe_key: input.dedupeKey || null,
      });
      return (data as string) || null;
    } catch {
      return null; // never block the caller's workflow
    }
  },
};

const KEY = ["notifications"] as const;

export function useNotifications() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => notificationService.list(),
    refetchInterval: 60000,
    retry: 1,
  });
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => notificationService.markRead(ids),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useResolveNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, approve, note }: { id: string; approve: boolean; note?: string }) =>
      notificationService.resolve(id, approve, note),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
}

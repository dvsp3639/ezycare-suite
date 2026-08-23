import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { AlertTriangle, Bell, ShieldCheck, ExternalLink } from "lucide-react";
import { istDisplayDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import {
  useMarkNotificationsRead,
  useResolveNotification,
  type AppNotification,
} from "@/modules/notifications";

const LEVEL_META = {
  notification: { icon: Bell, label: "Notification", cls: "bg-info/10 text-info border-info/20" },
  alert: { icon: AlertTriangle, label: "Alert", cls: "bg-warning/10 text-warning border-warning/20" },
  approval: { icon: ShieldCheck, label: "Approval", cls: "bg-destructive/10 text-destructive border-destructive/20" },
} as const;

const PRIORITY_CLS: Record<string, string> = {
  low: "text-muted-foreground",
  normal: "text-muted-foreground",
  high: "text-warning",
  critical: "text-destructive",
};

export function NotificationItem({
  n,
  compact = false,
  canApprove = false,
  onNavigate,
}: {
  n: AppNotification;
  compact?: boolean;
  canApprove?: boolean;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const markRead = useMarkNotificationsRead();
  const resolve = useResolveNotification();
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);

  const meta = LEVEL_META[n.level] ?? LEVEL_META.notification;
  const Icon = meta.icon;

  const open = () => {
    if (!n.read) markRead.mutate([n.id]);
    if (n.route) {
      navigate(n.route);
      onNavigate?.();
    }
  };

  const act = async (approve: boolean) => {
    try {
      await resolve.mutateAsync({ id: n.id, approve, note });
      toast.success(approve ? "Approved" : "Rejected");
      setShowNote(false);
      setNote("");
    } catch (e: any) {
      toast.error(e?.message || "Could not complete the action");
    }
  };

  return (
    <div
      className={cn(
        "border-b border-border px-3 py-2.5 last:border-0",
        !n.read && "bg-primary/[0.04]",
      )}
    >
      <div className="flex gap-2.5">
        <span className={cn("h-7 w-7 shrink-0 rounded-md border flex items-center justify-center", meta.cls)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <button onClick={open} className="text-left min-w-0 flex-1">
              <p className={cn("text-sm truncate", !n.read ? "font-semibold" : "font-medium")}>{n.title}</p>
              <p className="text-xs text-muted-foreground line-clamp-2">{n.message}</p>
            </button>
            {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <Badge variant="outline" className="h-4 px-1.5 text-[10px] uppercase">{n.module}</Badge>
            <span className={PRIORITY_CLS[n.priority] || ""}>{n.priority}</span>
            <span>·</span>
            <span>{istDisplayDateTime(n.createdAt)}</span>
            {n.route && (
              <button onClick={open} className="ml-auto inline-flex items-center gap-1 text-primary hover:underline">
                <ExternalLink className="h-3 w-3" /> Open
              </button>
            )}
          </div>

          {n.level === "approval" && (
            <div className="mt-2">
              {n.status === "pending" ? (
                canApprove ? (
                  <div className="space-y-2">
                    {showNote && !compact && (
                      <Textarea
                        rows={2}
                        placeholder="Reason / comment (optional)"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    )}
                    <div className="flex gap-2">
                      <Button size="sm" className="h-7" disabled={resolve.isPending} onClick={() => act(true)}>
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7"
                        disabled={resolve.isPending}
                        onClick={() => act(false)}
                      >
                        Reject
                      </Button>
                      {!compact && (
                        <Button size="sm" variant="ghost" className="h-7" onClick={() => setShowNote((s) => !s)}>
                          {showNote ? "Hide note" : "Add note"}
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <Badge variant="outline" className="text-[10px]">Pending admin approval</Badge>
                )
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  {n.status === "approved" ? "Approved" : "Rejected"}
                  {n.resolvedByName ? ` by ${n.resolvedByName}` : ""}
                  {n.resolvedAt ? ` · ${istDisplayDateTime(n.resolvedAt)}` : ""}
                  {n.resolutionNote ? ` · ${n.resolutionNote}` : ""}
                </p>
              )}
              {n.requestedByName && n.status === "pending" && (
                <p className="mt-1 text-[11px] text-muted-foreground">Requested by {n.requestedByName}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

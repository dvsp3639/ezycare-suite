import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications, useMarkNotificationsRead } from "@/modules/notifications";
import { NotificationItem } from "./NotificationItem";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { isHospitalAdmin, isSuperAdmin } = useAuth();
  const { data = [], isError } = useNotifications();
  const markRead = useMarkNotificationsRead();

  const unread = useMemo(() => data.filter((n) => !n.read), [data]);
  const pending = useMemo(() => data.filter((n) => n.level === "approval" && n.status === "pending"), [data]);
  const top = useMemo(() => data.slice(0, 12), [data]);

  if (isError) return null; // engine unavailable → app keeps working

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-9 w-9" aria-label="Notifications">
          <Bell className="h-[18px] w-[18px]" />
          {unread.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-[16px] rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-destructive-foreground">
              {unread.length > 99 ? "99+" : unread.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <div>
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-[11px] text-muted-foreground">
              {unread.length} unread · {pending.length} awaiting approval
            </p>
          </div>
          {unread.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => markRead.mutate(unread.map((n) => n.id))}
            >
              Mark all read
            </Button>
          )}
        </div>
        <ScrollArea className="max-h-[380px]">
          {top.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">You're all caught up.</p>
          ) : (
            top.map((n) => (
              <NotificationItem
                key={n.id}
                n={n}
                compact
                canApprove={isHospitalAdmin || isSuperAdmin}
                onNavigate={() => setOpen(false)}
              />
            ))
          )}
        </ScrollArea>
        <div className="border-t border-border p-2">
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              setOpen(false);
              navigate("/notifications");
            }}
          >
            Open Notification Center
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

import { useMemo, useState } from "react";
import { Bell, AlertTriangle, ShieldCheck, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications, useMarkNotificationsRead } from "@/modules/notifications";
import { NotificationItem } from "@/components/notifications/NotificationItem";

type TabKey = "all" | "unread" | "alerts" | "approvals";

const Notifications = () => {
  const { isHospitalAdmin, isSuperAdmin } = useAuth();
  const { data = [], isLoading, isError } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const [tab, setTab] = useState<TabKey>("all");
  const [q, setQ] = useState("");

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return data.filter((n) => {
      if (tab === "unread" && n.read) return false;
      if (tab === "alerts" && n.level !== "alert") return false;
      if (tab === "approvals" && n.level !== "approval") return false;
      if (!term) return true;
      return (
        n.title.toLowerCase().includes(term) ||
        n.message.toLowerCase().includes(term) ||
        n.module.toLowerCase().includes(term)
      );
    });
  }, [data, tab, q]);

  const unread = data.filter((n) => !n.read);
  const counts = {
    all: data.length,
    unread: unread.length,
    alerts: data.filter((n) => n.level === "alert").length,
    approvals: data.filter((n) => n.level === "approval" && n.status === "pending").length,
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Bell className="h-5 w-5 text-primary" /> Notification Center
          </h1>
          <p className="text-sm text-muted-foreground">
            All hospital events, alerts and approvals in one place.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Search notifications..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-52"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={!unread.length || markRead.isPending}
            onClick={() => markRead.mutate(unread.map((n) => n.id))}
          >
            Mark all read
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
        <TabsList>
          <TabsTrigger value="all"><Inbox className="mr-1.5 h-3.5 w-3.5" />All ({counts.all})</TabsTrigger>
          <TabsTrigger value="unread"><Bell className="mr-1.5 h-3.5 w-3.5" />Unread ({counts.unread})</TabsTrigger>
          <TabsTrigger value="alerts"><AlertTriangle className="mr-1.5 h-3.5 w-3.5" />Alerts ({counts.alerts})</TabsTrigger>
          <TabsTrigger value="approvals"><ShieldCheck className="mr-1.5 h-3.5 w-3.5" />Approval Required ({counts.approvals})</TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="mt-3">
          <Card className="overflow-hidden">
            {isError ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                Notifications are temporarily unavailable. All other workflows continue to work normally.
              </p>
            ) : isLoading ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">Loading...</p>
            ) : filtered.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">Nothing here.</p>
            ) : (
              filtered.map((n) => (
                <NotificationItem key={n.id} n={n} canApprove={isHospitalAdmin || isSuperAdmin} />
              ))
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Notifications;

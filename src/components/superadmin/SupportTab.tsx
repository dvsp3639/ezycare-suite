import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card } from "@/components/ui/card";
import { TicketThread } from "@/components/support/TicketThread";
import { TicketList, emptyFilters, type ListFilterState } from "@/components/support/TicketList";
import { useTicketList } from "@/modules/support/useTicketList";

export function SupportTab() {
  const { user } = useAuth();
  const [filters, setFilters] = useState<ListFilterState>(emptyFilters);
  const list = useTicketList(filters, { enabled: true, userId: user?.id });
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    supabase.from("hospitals").select("id, name").order("name").then(({ data }) => setNames(new Map((data || []).map((h: any) => [h.id, h.name]))));
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] xl:grid-cols-[420px_1fr] gap-4 lg:h-[calc(100vh-260px)] lg:min-h-[520px]">
      <Card className={`overflow-hidden flex-col ${selectedId ? "hidden lg:flex" : "flex"}`}>
        <TicketList rows={list.rows} total={list.total} page={list.page} loading={list.loading} error={list.error} selectedId={selectedId}
          filters={filters} onFilters={setFilters} onPage={list.setPage} onRetry={list.reload}
          onSelect={(t) => setSelectedId(t.id)} platform hospitalNames={names} unreadField="admin_unread_count" />
      </Card>
      <Card className={`flex-col overflow-hidden min-h-[70vh] lg:min-h-0 ${selectedId ? "flex" : "hidden lg:flex"}`}>
        {selectedId ? <TicketThread ticketId={selectedId} platform onBack={() => setSelectedId(null)} onChanged={list.reload} />
          : <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Select a ticket to view the conversation</div>}
      </Card>
    </div>
  );
}

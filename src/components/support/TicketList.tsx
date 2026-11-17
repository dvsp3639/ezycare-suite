import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Search, AlertTriangle, RefreshCw } from "lucide-react";
import { istDisplayDate } from "@/lib/datetime";
import type { Ticket } from "@/modules/support/api";
import { CATEGORIES, PRIORITIES, STATUSES, SUPPORT_LIMITS } from "@/modules/support/rules";

export interface ListFilterState { search: string; status: string; priority: string; category: string; from: string; to: string; hospitalId: string; assigned: "" | "me" | "unassigned"; }
export const emptyFilters: ListFilterState = { search: "", status: "", priority: "", category: "", from: "", to: "", hospitalId: "", assigned: "" };

const label = (s: string) => s.replace(/_/g, " ");

function Pick({ value, onChange, placeholder, options }: { value: string; onChange: (v: string) => void; placeholder: string; options: { value: string; label: string }[] }) {
  return (
    <Select value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
      <SelectTrigger className="h-9" aria-label={placeholder}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{placeholder}</SelectItem>
        {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function TicketList(props: {
  rows: Ticket[]; total: number; page: number; loading: boolean; error: string | null; selectedId: string | null;
  filters: ListFilterState; onFilters: (f: ListFilterState) => void; onPage: (p: number) => void; onRetry: () => void;
  onSelect: (t: Ticket) => void; platform?: boolean; hospitalNames?: Map<string, string>; unreadField: "hospital_unread_count" | "admin_unread_count";
}) {
  const { rows, total, page, loading, error, selectedId, filters, onFilters, platform, hospitalNames } = props;
  const set = (p: Partial<ListFilterState>) => onFilters({ ...filters, ...p });
  const pages = Math.max(1, Math.ceil(total / SUPPORT_LIMITS.pageSize));
  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="p-3 border-b border-border space-y-2">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={filters.search} onChange={(e) => set({ search: e.target.value })} placeholder="Ticket number or subject" className="pl-8 h-9" aria-label="Search tickets" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Pick value={filters.status} onChange={(v) => set({ status: v })} placeholder="All statuses" options={STATUSES.map((s) => ({ value: s, label: label(s) }))} />
          <Pick value={filters.priority} onChange={(v) => set({ priority: v })} placeholder="All priorities" options={PRIORITIES.map((s) => ({ value: s, label: s }))} />
          <Pick value={filters.category} onChange={(v) => set({ category: v })} placeholder="All categories" options={CATEGORIES.map((s) => ({ value: s, label: s }))} />
          {platform ? (
            <Pick value={filters.assigned} onChange={(v) => set({ assigned: v as ListFilterState["assigned"] })} placeholder="Any assignee" options={[{ value: "me", label: "Assigned to me" }, { value: "unassigned", label: "Unassigned" }]} />
          ) : <span />}
          {platform && hospitalNames && (
            <div className="col-span-2">
              <Pick value={filters.hospitalId} onChange={(v) => set({ hospitalId: v })} placeholder="All hospitals" options={[...hospitalNames].map(([id, n]) => ({ value: id, label: n }))} />
            </div>
          )}
          <Input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} className="h-9" aria-label="Created from" />
          <Input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} className="h-9" aria-label="Created to" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto min-h-[200px]">
        {error ? (
          <div className="p-6 text-center space-y-3" role="alert">
            <AlertTriangle className="h-5 w-5 mx-auto text-destructive" />
            <p className="text-sm">Tickets could not be loaded: {error}</p>
            <Button size="sm" variant="outline" onClick={props.onRetry}><RefreshCw className="h-4 w-4 mr-1" />Retry</Button>
          </div>
        ) : loading && rows.length === 0 ? (
          <div className="p-6 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">{Object.values(filters).some(Boolean) ? "No tickets match these filters." : platform ? "No tickets" : "No tickets yet. Click \"New Ticket\" to create one."}</p>
        ) : rows.map((t) => {
          const unread = t[props.unreadField];
          return (
            <button key={t.id} onClick={() => props.onSelect(t)}
              className={`w-full text-left p-3 border-b border-border hover:bg-muted transition-colors ${selectedId === t.id ? "bg-muted" : ""}`}>
              <div className="flex items-center justify-between mb-1 gap-2">
                <span className="text-[11px] text-muted-foreground">{t.ticket_no} · {istDisplayDate(t.created_at)}</span>
                <div className="flex items-center gap-1">
                  {unread > 0 && <Badge className="text-[10px] px-1.5" aria-label={`${unread} unread`}>{unread}</Badge>}
                  <Badge variant="outline" className="text-[10px]">{label(t.status)}</Badge>
                </div>
              </div>
              <p className={`text-sm truncate ${unread > 0 ? "font-semibold" : "font-medium"}`}>{t.subject}</p>
              {platform && <p className="text-xs text-muted-foreground truncate">{hospitalNames?.get(t.hospital_id) ?? "Unknown hospital"}</p>}
              <div className="flex gap-1 mt-1 flex-wrap">
                <Badge variant="secondary" className="text-[10px]">{t.priority}</Badge>
                <Badge variant="secondary" className="text-[10px]">{t.category}</Badge>
                {t.archived_at && <Badge variant="outline" className="text-[10px]">archived</Badge>}
              </div>
            </button>
          );
        })}
      </div>
      {total > SUPPORT_LIMITS.pageSize && (
        <div className="flex items-center justify-between p-2 border-t border-border text-xs">
          <Button size="sm" variant="ghost" disabled={page === 0 || loading} onClick={() => props.onPage(page - 1)}>Previous</Button>
          <span>Page {page + 1} of {pages}</span>
          <Button size="sm" variant="ghost" disabled={page + 1 >= pages || loading} onClick={() => props.onPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

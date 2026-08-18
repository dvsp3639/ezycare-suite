import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, Stethoscope } from "lucide-react";
import { daycareService } from "@/modules/daycare/services";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Lets a lab technician find an active Day Care case (paper lab request) and open it to add tests. */
export function DayCareCaseSearchDialog({ open, onOpenChange }: Props) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) { setQuery(""); setResults([]); return; }
    const q = query.trim();
    if (q.length < 2) { setResults([]); return; }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const rows = await daycareService.searchActiveSessions(q);
        if (active) setResults(rows);
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => { active = false; clearTimeout(t); };
  }, [query, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Stethoscope className="h-4 w-4 text-primary" /> Open Day Care case
          </DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            autoFocus
            className="pl-9"
            placeholder="Search by name, registration no. or mobile…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="max-h-72 overflow-y-auto rounded-md border border-border divide-y divide-border">
          {loading && <p className="p-3 text-sm text-muted-foreground">Searching…</p>}
          {!loading && query.trim().length >= 2 && results.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">No active Day Care case found.</p>
          )}
          {results.map((s) => (
            <button
              key={s.id}
              onClick={() => { onOpenChange(false); navigate(`/day-care/case/${s.id}`); }}
              className="w-full text-left px-3 py-2 hover:bg-muted"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{s.patientName}</span>
                <Badge variant="outline" className="text-[10px]">{s.status}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {s.registrationNumber} · {s.mobile || "—"} · {s.doctorName || "—"}
              </p>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Use “+ Lab” inside the case to add the paper-requested test — it creates a linked Day Care lab order here.
        </p>
      </DialogContent>
    </Dialog>
  );
}

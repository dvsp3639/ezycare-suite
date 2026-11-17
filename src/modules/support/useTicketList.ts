import { useCallback, useEffect, useRef, useState } from "react";
import { listTickets, type Ticket } from "./api";
import { SUPPORT_LIMITS } from "./rules";
import type { ListFilterState } from "@/components/support/TicketList";

export function useTicketList(filters: ListFilterState, opts: { enabled: boolean; hospitalId?: string; userId?: string }) {
  const [rows, setRows] = useState<Ticket[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!opts.enabled) return;
    const my = ++seq.current;
    setLoading(true);
    try {
      const r = await listTickets({ ...filters, hospitalId: opts.hospitalId || filters.hospitalId, page, userId: opts.userId, includeArchived: true });
      if (my !== seq.current) return;
      setRows(r.rows); setTotal(r.total); setError(null);
    } catch (e: any) {
      if (my === seq.current) setError(e.message); // keep previous rows
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [filters, page, opts.enabled, opts.hospitalId, opts.userId]);

  useEffect(() => { setPage(0); }, [filters, opts.hospitalId]);
  useEffect(() => {
    const t = window.setTimeout(load, 250);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") load(); }, SUPPORT_LIMITS.pollMs);
    window.addEventListener("focus", load);
    return () => { window.clearTimeout(t); window.clearInterval(timer); window.removeEventListener("focus", load); };
  }, [load]);

  return { rows, total, page, setPage, loading, error, reload: load };
}

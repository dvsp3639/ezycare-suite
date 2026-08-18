import { useEffect, useMemo, useRef, useState } from "react";
import { Search, PackageX } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { highlightMatch } from "@/lib/highlightMatch";
import { useSmartMedicineSearch } from "@/modules/pharmacy/useSmartMedicineSearch";
import type { Medicine } from "@/modules/pharmacy/types";

interface Props {
  value: string;
  onChange: (name: string) => void;
  onPick?: (med: Medicine) => void;
  disabled?: boolean;
  placeholder?: string;
}

/** Inventory-backed medicine picker for consultation prescriptions.
 *  Shows only medicines available in this hospital's pharmacy stock, with live balance. */
export function RxMedicineInput({ value, onChange, onPick, disabled, placeholder = "Search inventory medicines…" }: Props) {
  const { query, setQuery, results, pickMedicine } = useSmartMedicineSearch({ limit: 12 });
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  // keep external value in sync with the search box
  useEffect(() => {
    if (value !== query) setQuery(value || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  // only in-stock, non-expired medicines are prescribable
  const available = useMemo(
    () => results.filter((r) => r.stockStatus !== "out" && !r.expired),
    [results],
  );

  const select = (r: (typeof available)[number]) => {
    const m = r.medicine;
    const label = m.strength ? `${m.name} ${m.strength}` : m.name;
    onChange(label);
    setQuery(label);
    onPick?.(m);
    pickMedicine(m.id);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || available.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => Math.min(h + 1, available.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); const r = available[highlight]; if (r) select(r); }
    else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div ref={boxRef} className="relative">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
      <Input
        value={query}
        disabled={disabled}
        onChange={(e) => { setQuery(e.target.value); onChange(e.target.value); setHighlight(0); setOpen(e.target.value.trim().length >= 2); }}
        onFocus={() => query.trim().length >= 2 && setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="pl-8 text-sm"
        aria-label="Search inventory medicines"
      />
      {open && !disabled && (
        <div className="absolute z-50 mt-1 w-full rounded-lg border border-border bg-popover shadow-lg overflow-hidden">
          {available.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground flex flex-col items-center gap-1">
              <PackageX className="h-4 w-4" />
              No medicine available in inventory for "{query}"
            </div>
          ) : (
            <ul className="max-h-64 overflow-y-auto divide-y divide-border">
              {available.map((r, i) => {
                const m = r.medicine;
                const low = r.stockStatus === "low";
                return (
                  <li
                    key={m.id}
                    onMouseEnter={() => setHighlight(i)}
                    onClick={() => select(r)}
                    className={cn("px-3 py-2 cursor-pointer text-xs", i === highlight ? "bg-accent" : "hover:bg-accent/50")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">
                        {highlightMatch(m.name, query)}
                        {m.strength ? <span className="text-muted-foreground font-normal"> · {m.strength}</span> : null}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] shrink-0",
                          low ? "border-amber-500/40 text-amber-600 bg-amber-500/10" : "border-emerald-500/40 text-emerald-600 bg-emerald-500/10",
                        )}
                      >
                        {low ? "Low" : "In stock"} · {m.stock} {m.unit || ""}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {m.genericName ? <>{m.genericName} · </> : null}
                      {m.dosageForm ? <>{m.dosageForm} · </> : null}
                      Batch {m.batchNo || "—"}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, Plus, Loader2, Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  /** Comma-separated list of conditions */
  value: string;
  onChange: (value: string) => void;
}

interface ConditionRow {
  id: string;
  name: string;
  category: string | null;
}

const parse = (v: string) =>
  (v || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export default function ChronicConditionsSelect({ value, onChange }: Props) {
  const selected = useMemo(() => parse(value), [value]);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<ConditionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const q = query.trim();
    setLoading(true);
    const t = setTimeout(async () => {
      const req = supabase
        .from("chronic_conditions" as any)
        .select("id,name,category")
        .order("name")
        .limit(50);
      const { data } = q ? await req.ilike("name", `%${q}%`) : await req;
      if (!active) return;
      setOptions((data as unknown as ConditionRow[]) || []);
      setLoading(false);
    }, 150);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query]);

  const toggle = (name: string) => {
    const exists = selected.some((s) => s.toLowerCase() === name.toLowerCase());
    const next = exists
      ? selected.filter((s) => s.toLowerCase() !== name.toLowerCase())
      : [...selected, name];
    onChange(next.join(", "));
  };

  const addCustom = () => {
    const q = query.trim();
    if (!q) return;
    if (!selected.some((s) => s.toLowerCase() === q.toLowerCase())) {
      onChange([...selected, q].join(", "));
    }
    setQuery("");
  };

  const exactExists = options.some(
    (o) => o.name.toLowerCase() === query.trim().toLowerCase()
  );

  return (
    <div className="space-y-2">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((s) => (
            <Badge key={s} variant="secondary" className="gap-1 pr-1">
              {s}
              <button
                type="button"
                onClick={() => toggle(s)}
                className="rounded-full hover:bg-muted p-0.5"
                aria-label={`Remove ${s}`}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      <div className="relative">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder="Type to search conditions (e.g., D for Diabetes) — optional"
        />
        {open && (
          <div className="absolute z-[70] mt-1 w-full max-h-64 overflow-y-auto rounded-md border border-border bg-popover shadow-lg">
            {loading && (
              <div className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
              </div>
            )}
            {!loading && options.length === 0 && (
              <div className="px-3 py-2 text-sm text-muted-foreground">No matches</div>
            )}
            {!loading &&
              options.map((o) => {
                const isSel = selected.some(
                  (s) => s.toLowerCase() === o.name.toLowerCase()
                );
                return (
                  <button
                    key={o.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => toggle(o.name)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent",
                      isSel && "bg-accent/50"
                    )}
                  >
                    <span className="text-foreground">{o.name}</span>
                    <span className="flex items-center gap-2">
                      {o.category && (
                        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          {o.category}
                        </span>
                      )}
                      {isSel && <Check className="h-3.5 w-3.5 text-primary" />}
                    </span>
                  </button>
                );
              })}
            {query.trim() && !exactExists && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={addCustom}
                className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-sm hover:bg-accent"
              >
                <Plus className="h-3.5 w-3.5" /> Add "{query.trim()}"
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
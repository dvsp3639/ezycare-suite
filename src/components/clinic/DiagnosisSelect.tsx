import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, Plus, Search, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  /** Doctor name — used to resolve configured specialties. */
  doctorName?: string | null;
  /** Fallback specialty (e.g. from the doctor schedule). */
  fallbackSpecialty?: string | null;
  /** Comma-separated selected diagnoses. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

interface DiagnosisRow {
  id: string;
  name: string;
  specialty: string;
  icon: string;
}

const parse = (v: string) => (v || "").split(",").map((s) => s.trim()).filter(Boolean);

/** Loose match between a doctor's free-text specialty and a catalog specialty. */
const matches = (docSpec: string, catalogSpec: string) => {
  const a = docSpec.toLowerCase().trim();
  const b = catalogSpec.toLowerCase().trim();
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const stem = b.replace(/(ics|ology|logy|y|s)$/i, "");
  return stem.length > 4 && a.includes(stem);
};

export function DiagnosisSelect({ doctorName, fallbackSpecialty, value, onChange, disabled }: Props) {
  const selected = useMemo(() => parse(value), [value]);
  const [all, setAll] = useState<DiagnosisRow[]>([]);
  const [docSpecialties, setDocSpecialties] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("");

  // Load the diagnosis master (global defaults + hospital-specific, RLS scoped)
  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("diagnosis_master" as any)
        .select("id,name,specialty,icon")
        .eq("is_active", true)
        .order("specialty")
        .order("sort_order");
      if (!active) return;
      setAll(((data as unknown as DiagnosisRow[]) || []));
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  // Resolve the doctor's configured specialty / specialties
  useEffect(() => {
    let active = true;
    (async () => {
      const specs: string[] = [];
      const name = (doctorName || "").replace(/^dr\.?\s+/i, "").trim();
      if (name) {
        const { data: staff } = await supabase
          .from("staff_members")
          .select("id, specialization, department")
          .ilike("name", `%${name}%`)
          .limit(1)
          .maybeSingle();
        if (staff) {
          if (staff.specialization) specs.push(staff.specialization);
          if (staff.department) specs.push(staff.department);
          const { data: links } = await supabase
            .from("staff_specializations")
            .select("specializations(name)")
            .eq("staff_id", staff.id);
          for (const l of (links as any[]) || []) {
            const n = l?.specializations?.name;
            if (n) specs.push(n);
          }
        }
      }
      if (fallbackSpecialty) specs.push(fallbackSpecialty);
      if (!active) return;
      setDocSpecialties(Array.from(new Set(specs.filter(Boolean))));
    })();
    return () => { active = false; };
  }, [doctorName, fallbackSpecialty]);

  const catalogSpecialties = useMemo(
    () => Array.from(new Set(all.map((d) => d.specialty))),
    [all]
  );

  /** Catalog categories relevant to this doctor. */
  const categories = useMemo(() => {
    const hits = catalogSpecialties.filter((cs) => docSpecialties.some((ds) => matches(ds, cs)));
    // General Medicine is always a useful safety net for any doctor
    if (hits.length && !hits.includes("General Medicine") && catalogSpecialties.includes("General Medicine")) {
      hits.push("General Medicine");
    }
    return hits;
  }, [catalogSpecialties, docSpecialties]);

  const tabs = useMemo(() => {
    const base = categories.length ? categories : catalogSpecialties.includes("General Medicine") ? ["General Medicine"] : [];
    return [...base, "All"];
  }, [categories, catalogSpecialties]);

  useEffect(() => {
    if (!activeTab || !tabs.includes(activeTab)) setActiveTab(tabs[0] || "All");
  }, [tabs, activeTab]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length >= 2) {
      return all.filter((d) => d.name.toLowerCase().includes(q)).slice(0, 24);
    }
    if (activeTab === "All") return all.slice(0, 60);
    return all.filter((d) => d.specialty === activeTab);
  }, [all, query, activeTab]);

  const isSelected = (name: string) => selected.some((s) => s.toLowerCase() === name.toLowerCase());

  const toggle = (name: string) => {
    if (disabled) return;
    if (isSelected(name)) {
      onChange(selected.filter((s) => s.toLowerCase() !== name.toLowerCase()).join(", "));
      return;
    }
    onChange([...selected, name].join(", "));
  };

  const addCustom = () => {
    const c = custom.trim();
    if (!c) return;
    if (!isSelected(c)) onChange([...selected, c].join(", "));
    setCustom("");
    setShowCustom(false);
  };

  return (
    <div className="space-y-3">
      {/* Final diagnosis — always editable free text */}
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g., Type 2 Diabetes, Viral Fever"
        disabled={disabled}
      />

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((s) => (
            <Badge key={s} variant="secondary" className="gap-1 pr-1">
              {s}
              {!disabled && (
                <button
                  type="button"
                  onClick={() => toggle(s)}
                  className="rounded-full p-0.5 hover:bg-muted"
                  aria-label={`Remove ${s}`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </Badge>
          ))}
        </div>
      )}

      {!disabled && (
        <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActiveTab(t)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[11px] transition-colors",
                  activeTab === t
                    ? "border-primary bg-primary/10 text-primary font-medium"
                    : "border-border bg-background text-muted-foreground hover:bg-accent"
                )}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search all diagnoses (2+ letters)…"
              className="h-9 pl-9 text-sm"
            />
          </div>

          {loading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading diagnosis suggestions…
            </div>
          ) : visible.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No matching diagnosis — add it as a custom diagnosis below.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto">
              {visible.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => toggle(d.name)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors",
                    isSelected(d.name)
                      ? "border-primary bg-primary/10 text-primary font-medium"
                      : "border-border bg-background text-foreground hover:bg-accent"
                  )}
                >
                  <span aria-hidden>{d.icon || "🩺"}</span>
                  {d.name}
                </button>
              ))}
            </div>
          )}

          {showCustom ? (
            <div className="flex gap-2">
              <Input
                autoFocus
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); addCustom(); }
                  if (e.key === "Escape") { setShowCustom(false); setCustom(""); }
                }}
                placeholder="Custom diagnosis"
                className="h-9 text-sm"
              />
              <Button type="button" size="sm" className="h-9" onClick={addCustom}>Add</Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-xs"
              onClick={() => setShowCustom(true)}
            >
              <Plus className="h-3 w-3" /> Custom Diagnosis
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

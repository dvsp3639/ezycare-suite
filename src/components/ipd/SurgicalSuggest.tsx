import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Search, Plus, X, Lightbulb, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import {
  surgicalTemplateService, buildGroups, specialtyMatches,
  type SurgicalTemplate, type SuggestionGroup,
} from "@/modules/ipd/surgicalTemplates";

/* ─────────────── shared chip row ─────────────── */

function ChipGroups({
  groups, isActive, onPick,
}: {
  groups: SuggestionGroup[];
  isActive: (content: string) => boolean;
  onPick: (content: string) => void;
}) {
  if (!groups.length) return null;
  return (
    <div className="space-y-2">
      {groups.map((g) => (
        <div key={g.title} className="space-y-1">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{g.title}</p>
          <div className="flex flex-wrap gap-1.5">
            {g.items.map((it) => (
              <button
                key={`${g.title}-${it.content}`}
                type="button"
                onClick={() => onPick(it.content)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                  isActive(it.content)
                    ? "border-primary bg-primary/10 text-primary font-medium"
                    : "border-border bg-background text-foreground hover:bg-accent"
                )}
              >
                {it.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ─────────────── Pre-op diagnosis ─────────────── */

interface DiagProps {
  value: string;
  onChange: (v: string) => void;
  procedure?: string;
  specialty?: string | null;
  surgeonName?: string | null;
}

const parseList = (v: string) => (v || "").split(",").map((s) => s.trim()).filter(Boolean);

export function PreOpDiagnosisField({ value, onChange, procedure, specialty, surgeonName }: DiagProps) {
  const [templates, setTemplates] = useState<SurgicalTemplate[]>([]);
  const [master, setMaster] = useState<{ name: string; specialty: string }[]>([]);
  const [hist, setHist] = useState<{ recent: string[]; frequent: string[] }>({ recent: [], frequent: [] });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const [t, h, m] = await Promise.all([
        surgicalTemplateService.list("diagnosis").catch(() => []),
        surgicalTemplateService.history("pre_op_diagnosis").catch(() => ({ recent: [], frequent: [] })),
        supabase.from("diagnosis_master" as any).select("name,specialty").eq("is_active", true).order("sort_order"),
      ]);
      if (!active) return;
      setTemplates(t);
      setHist(h);
      setMaster(((m.data as any[]) || []).map((r) => ({ name: r.name, specialty: r.specialty })));
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  const merged = useMemo<SurgicalTemplate[]>(() => {
    const fromMaster = master
      .filter((d) => specialtyMatches(specialty, d.specialty))
      .map((d, i) => ({
        id: `m-${i}-${d.name}`, kind: "diagnosis" as const, label: d.name, content: d.name,
        specialty: d.specialty, procedureKeyword: null, sortOrder: 100 + i, hospitalId: null,
      }));
    return [...templates, ...fromMaster];
  }, [templates, master, specialty]);

  const groups = useMemo(
    () => buildGroups(merged, { procedure, specialty, recent: hist.recent, frequent: hist.frequent }),
    [merged, procedure, specialty, hist]
  );

  const selected = parseList(value);
  const isActive = (c: string) => selected.some((s) => s.toLowerCase() === c.toLowerCase());
  const toggle = (c: string) => {
    if (isActive(c)) onChange(selected.filter((s) => s.toLowerCase() !== c.toLowerCase()).join(", "));
    else onChange([...selected, c].join(", "));
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const pool = [
      ...merged.map((t) => t.content),
      ...master.map((m) => m.name),
      ...hist.recent,
    ];
    return Array.from(new Set(pool.filter((p) => p.toLowerCase().includes(q)))).slice(0, 20);
  }, [query, merged, master, hist]);

  return (
    <div className="space-y-2">
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. Acute Appendicitis"
      />

      {selected.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((s) => (
            <Badge key={s} variant="secondary" className="gap-1 pr-1">
              {s}
              <button type="button" onClick={() => toggle(s)} className="rounded-full p-0.5 hover:bg-muted" aria-label={`Remove ${s}`}>
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search diagnosis (2+ letters)…"
            className="h-8 pl-8 text-xs"
          />
        </div>

        {loading ? (
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Loading suggestions…
          </p>
        ) : query.trim().length >= 2 ? (
          results.length ? (
            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
              {results.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => toggle(r)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                    isActive(r) ? "border-primary bg-primary/10 text-primary font-medium"
                      : "border-border bg-background hover:bg-accent"
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">No match — type the diagnosis directly above.</p>
          )
        ) : groups.length ? (
          <div className="max-h-44 overflow-y-auto">
            <ChipGroups groups={groups} isActive={isActive} onPick={toggle} />
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            No suggestions yet{surgeonName ? ` for ${surgeonName}` : ""} — enter the diagnosis above.
          </p>
        )}
      </div>
    </div>
  );
}

/* ─────────────── Prompt-assisted text area ─────────────── */

interface PromptProps {
  kind: "note" | "instruction";
  value: string;
  onChange: (v: string) => void;
  procedure?: string;
  specialty?: string | null;
  rows?: number;
  placeholder?: string;
}

const lines = (v: string) => (v || "").split("\n").map((l) => l.trim()).filter(Boolean);

export function PromptTextarea({ kind, value, onChange, procedure, specialty, rows = 3, placeholder }: PromptProps) {
  const [templates, setTemplates] = useState<SurgicalTemplate[]>([]);
  const [custom, setCustom] = useState("");
  const [showCustom, setShowCustom] = useState(false);

  useEffect(() => {
    let active = true;
    surgicalTemplateService.list(kind).then((t) => active && setTemplates(t)).catch(() => {});
    return () => { active = false; };
  }, [kind]);

  const groups = useMemo(() => buildGroups(templates, { procedure, specialty }), [templates, procedure, specialty]);

  const current = lines(value);
  const isActive = (c: string) => current.some((l) => l.toLowerCase() === c.trim().toLowerCase());

  const toggle = (c: string) => {
    const text = c.trim();
    if (isActive(text)) {
      onChange(current.filter((l) => l.toLowerCase() !== text.toLowerCase()).join("\n"));
      return;
    }
    onChange([...current, text].join("\n"));
  };

  const addCustom = () => {
    const c = custom.trim();
    if (!c) return;
    onChange([...current, c].join("\n"));
    setCustom("");
    setShowCustom(false);
  };

  return (
    <div className="space-y-2">
      <Textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <div className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-2">
        <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <Lightbulb className="h-3 w-3" /> Suggestions — optional, fully editable
        </p>
        {groups.length ? (
          <div className="max-h-36 overflow-y-auto">
            <ChipGroups groups={groups} isActive={isActive} onPick={toggle} />
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">No templates configured — type freely above.</p>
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
              placeholder="Custom line"
              className="h-8 text-xs"
            />
            <Button type="button" size="sm" className="h-8" onClick={addCustom}>Add</Button>
          </div>
        ) : (
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => setShowCustom(true)}>
            <Plus className="h-3 w-3" /> Custom
          </Button>
        )}
      </div>
    </div>
  );
}

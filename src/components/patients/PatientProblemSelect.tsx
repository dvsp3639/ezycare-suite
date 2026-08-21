import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { X, Plus, Search, Clock, Star, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  /** Doctor specialty / department, e.g. "Orthopedics" */
  specialty?: string | null;
  /** Doctor name — recent/frequent lists are tracked per doctor. */
  doctorName?: string | null;
  /** Comma-separated list of selected problems */
  value: string;
  onChange: (value: string) => void;
}

interface ProblemRow {
  id: string;
  name: string;
  specialty: string;
  icon: string;
}

const RECENT_KEY = "ezyop.problems.recent.v2";
const FREQ_KEY = "ezyop.problems.freq.v2";

const parse = (v: string) =>
  (v || "").split(",").map((s) => s.trim()).filter(Boolean);

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

/** Match a doctor's free-text specialization to catalog specialties. */
const matchSpecialty = (specialty: string, all: ProblemRow[]) => {
  const s = (specialty || "").toLowerCase().trim();
  if (!s) return [];
  const specialties = Array.from(new Set(all.map((p) => p.specialty)));
  const hit = specialties.find((x) => {
    const a = x.toLowerCase();
    const stem = a.replace(/(ics|ology|logy|y|s)$/i, "");
    return a === s || s.includes(a) || a.includes(s) || (stem.length > 4 && s.includes(stem));
  });
  return hit ? all.filter((p) => p.specialty === hit) : [];
};

export default function PatientProblemSelect({ specialty, doctorName, value, onChange }: Props) {
  const selected = useMemo(() => parse(value), [value]);
  const [all, setAll] = useState<ProblemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  // Scoped per doctor (falls back to department) so an orthopedic doctor never
  // inherits recents/frequents from other departments.
  const scope = useMemo(
    () => (doctorName || specialty || "general").toLowerCase().trim(),
    [doctorName, specialty]
  );
  const [recentMap, setRecentMap] = useState<Record<string, string[]>>(() =>
    readJson<Record<string, string[]>>(RECENT_KEY, {})
  );
  const [freqMap, setFreqMap] = useState<Record<string, Record<string, number>>>(() =>
    readJson<Record<string, Record<string, number>>>(FREQ_KEY, {})
  );
  const recent = recentMap[scope] || [];
  const freq = freqMap[scope] || {};

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("problem_master" as any)
        .select("id,name,specialty,icon")
        .order("sort_order");
      if (!active) return;
      setAll(((data as unknown as ProblemRow[]) || []));
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  const iconFor = (name: string) =>
    all.find((p) => p.name.toLowerCase() === name.toLowerCase())?.icon || "🩺";

  const suggested = useMemo(() => {
    const bySpec = matchSpecialty(specialty || "", all);
    if (bySpec.length) return bySpec;
    return all.filter((p) => p.specialty === "General Medicine" || p.specialty === "General");
  }, [specialty, all]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return all.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 12);
  }, [query, all]);

  const frequent = useMemo(
    () =>
      Object.entries(freq)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([name]) => name),
    [freq]
  );

  const isSelected = (name: string) =>
    selected.some((s) => s.toLowerCase() === name.toLowerCase());

  const remember = (name: string) => {
    const nextRecent = {
      ...recentMap,
      [scope]: [name, ...recent.filter((r) => r.toLowerCase() !== name.toLowerCase())].slice(0, 8),
    };
    const nextFreq = { ...freqMap, [scope]: { ...freq, [name]: (freq[name] || 0) + 1 } };
    setRecentMap(nextRecent);
    setFreqMap(nextFreq);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecent));
      localStorage.setItem(FREQ_KEY, JSON.stringify(nextFreq));
    } catch { /* storage unavailable — non-critical */ }
  };

  const toggle = (name: string) => {
    if (isSelected(name)) {
      onChange(selected.filter((s) => s.toLowerCase() !== name.toLowerCase()).join(", "));
      return;
    }
    onChange([...selected, name].join(", "));
    remember(name);
  };

  const addCustom = () => {
    const c = custom.trim();
    if (!c) return;
    if (!isSelected(c)) {
      onChange([...selected, c].join(", "));
      remember(c);
    }
    setCustom("");
    setShowCustom(false);
  };

  const Chip = ({ name, icon }: { name: string; icon?: string }) => (
    <button
      type="button"
      onClick={() => toggle(name)}
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors",
        isSelected(name)
          ? "border-primary bg-primary/10 text-primary font-medium"
          : "border-border bg-background text-foreground hover:bg-accent"
      )}
    >
      <span aria-hidden>{icon || iconFor(name)}</span>
      {name}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">Patient Problem</Label>
        {specialty && (
          <Badge variant="outline" className="text-[10px]">{specialty}</Badge>
        )}
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((s) => (
            <Badge key={s} variant="secondary" className="gap-1 pr-1">
              <span aria-hidden>{iconFor(s)}</span>
              {s}
              <button
                type="button"
                onClick={() => toggle(s)}
                className="rounded-full p-0.5 hover:bg-muted"
                aria-label={`Remove ${s}`}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search problems (type 2+ letters)…"
          className="h-9 pl-9 text-sm"
        />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading problems…
        </div>
      ) : query.trim().length >= 2 ? (
        <div className="flex flex-wrap gap-1.5">
          {searchResults.length === 0 ? (
            <p className="text-xs text-muted-foreground">No matches — use "Other / Custom Problem" below.</p>
          ) : (
            searchResults.map((p) => <Chip key={p.id} name={p.name} icon={p.icon} />)
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {recent.length > 0 && (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Clock className="h-3 w-3" /> Recently used{doctorName ? ` — ${doctorName}` : ""}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {recent.slice(0, 6).map((n) => <Chip key={`r-${n}`} name={n} />)}
              </div>
            </div>
          )}

          {frequent.length > 0 && (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Star className="h-3 w-3" /> Frequently used{doctorName ? ` — ${doctorName}` : ""}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {frequent.map((n) => <Chip key={`f-${n}`} name={n} />)}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              {specialty ? `Suggested for ${specialty}` : "Common problems"}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {suggested.map((p) => <Chip key={p.id} name={p.name} icon={p.icon} />)}
            </div>
          </div>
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
            placeholder="Describe the problem"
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
          <Plus className="h-3 w-3" /> Other / Custom Problem
        </Button>
      )}
    </div>
  );
}

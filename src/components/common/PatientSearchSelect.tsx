import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X, Loader2, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { patientService } from "@/modules/patients/services";
import { toTitleCaseName } from "@/lib/utils";

export interface SelectablePatient {
  id: string;
  name: string;
  registrationNumber?: string | null;
  mobile?: string | null;
  gender?: string | null;
  age?: number | string | null;
}

export function maskMobile(mobile?: string | null) {
  const s = (mobile || "").replace(/\D/g, "");
  if (s.length < 4) return s || "—";
  return `${s.slice(0, 2)}${"*".repeat(Math.max(0, s.length - 4))}${s.slice(-2)}`;
}

const isDigits = (q: string) => /^\d+$/.test(q);

/** Rank: exact mobile / reg-no matches first, then prefix matches, then name matches. */
function rank(p: SelectablePatient, q: string) {
  const ql = q.toLowerCase().trim();
  const reg = (p.registrationNumber || "").toLowerCase();
  const mob = (p.mobile || "").toLowerCase();
  const name = (p.name || "").toLowerCase();
  if (mob === ql || reg === ql) return 0;
  if (mob.startsWith(ql) || reg.startsWith(ql)) return 1;
  if (mob.includes(ql) || reg.includes(ql)) return 2;
  if (name.startsWith(ql)) return 3;
  if (name.includes(ql)) return 4;
  return 5;
}

/**
 * Search-first patient picker — never loads the full patient list.
 * Search by mobile number, registration ID, or (secondary) partial name.
 */
export function PatientSearchSelect({
  value,
  onSelect,
  label = "Patient *",
  placeholder = "Search by mobile number or Registration ID…",
}: {
  value: SelectablePatient | null;
  onSelect: (p: SelectablePatient | null) => void;
  label?: string;
  placeholder?: string;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SelectablePatient[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); setSearched(false); setLoading(false); return; }
    const my = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const rows = (await patientService.search(term)) as unknown as SelectablePatient[];
        if (my !== seq.current) return;
        setResults(rows.slice(0, 50));
        setSearched(true);
      } catch {
        if (my === seq.current) { setResults([]); setSearched(true); }
      } finally {
        if (my === seq.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const ordered = useMemo(
    () => [...results].sort((a, b) => rank(a, q) - rank(b, q)).slice(0, 8),
    [results, q],
  );

  if (value) {
    return (
      <div>
        <Label>Patient</Label>
        <div className="mt-1 rounded-md border border-border bg-muted/30 p-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">{toTitleCaseName(value.name || "")}</p>
            <p className="text-xs text-muted-foreground truncate">
              {value.registrationNumber || "—"}
              {value.gender ? ` • ${value.gender}` : ""}
              {value.age !== null && value.age !== undefined && value.age !== "" ? ` • ${value.age} yrs` : ""}
            </p>
            <p className="text-xs text-muted-foreground">{maskMobile(value.mobile)}</p>
          </div>
          <Button
            type="button" variant="ghost" size="sm" className="h-7 text-xs shrink-0"
            onClick={() => { onSelect(null); setQ(""); setResults([]); setSearched(false); }}
          >
            <X className="h-3 w-3 mr-1" /> Change patient
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Label>{label}</Label>
      <div className="relative mt-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          className="pl-9"
          inputMode={isDigits(q) ? "numeric" : "text"}
          autoComplete="off"
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />}
      </div>

      {q.trim().length >= 2 && (
        <div className="mt-2 rounded-md border border-border overflow-hidden">
          {ordered.length > 0 ? (
            <ul className="max-h-64 overflow-y-auto divide-y divide-border">
              {ordered.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(p)}
                    className="w-full text-left px-3 py-2 hover:bg-accent transition-colors flex items-start gap-2"
                  >
                    <UserRound className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{toTitleCaseName(p.name || "")}</p>
                      <p className="text-xs text-muted-foreground truncate">{p.registrationNumber || "—"}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {maskMobile(p.mobile)}
                        {p.gender ? ` • ${p.gender}` : ""}
                        {p.age !== null && p.age !== undefined && p.age !== "" ? ` • ${p.age} yrs` : ""}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : !loading && searched ? (
            <div className="p-3 text-center">
              <p className="text-sm text-muted-foreground">No patient found.</p>
              <Button type="button" variant="outline" size="sm" className="mt-2 h-7 text-xs" onClick={() => navigate("/patient-registration")}>
                Go to Patient Registration
              </Button>
            </div>
          ) : (
            <div className="p-3 text-xs text-muted-foreground">Searching…</div>
          )}
        </div>
      )}
    </div>
  );
}

export default PatientSearchSelect;

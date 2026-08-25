import { Badge } from "@/components/ui/badge";
import { cn, toTitleCaseName } from "@/lib/utils";

export interface PatientDetailsBarProps {
  name?: string | null;
  regNo?: string | null;
  age?: number | string | null;
  gender?: string | null;
  mobile?: string | null;
  doctor?: string | null;
  /** Case / order status shown as a badge next to the name. */
  status?: string | null;
  /** Optional origin badge (OP / IP / Day Care / Walk-in). */
  source?: string | null;
  /** Extra key/value pairs rendered after the standard fields. */
  extra?: { label: string; value?: string | null }[];
  /** Rendered at the right side of the header row (buttons, totals…). */
  actions?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

const dash = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v).trim();
  return s ? s : "—";
};

/**
 * Single source of truth for patient identity across Day Care, Pharmacy and
 * Diagnostics — always renders Name, Reg. No., Age, Gender, Mobile, Doctor and
 * Case Status so every module shows the exact same details.
 */
export function PatientDetailsBar(props: PatientDetailsBarProps) {
  const { name, regNo, age, gender, mobile, doctor, status, source, extra = [], actions, className, compact } = props;
  const fields = [
    { label: "Reg. No.", value: dash(regNo) },
    { label: "Age", value: age === null || age === undefined || age === "" ? "—" : `${age} yrs` },
    { label: "Gender", value: dash(gender) },
    { label: "Mobile", value: dash(mobile) },
    { label: "Doctor", value: dash(doctor) },
    { label: "Case Status", value: dash(status) },
    ...extra.map((e) => ({ label: e.label, value: dash(e.value) })),
  ];

  return (
    <div className={cn("rounded-xl border border-border bg-card p-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <h2 className={cn("font-semibold text-foreground truncate", compact ? "text-sm" : "text-lg")}>{name ? toTitleCaseName(String(name)) : "—"}</h2>
          {regNo && <Badge variant="outline" className="text-[10px]">{regNo}</Badge>}
          {status && <Badge className="text-[10px]">{status}</Badge>}
          {source && <Badge variant="secondary" className="text-[10px]">{source}</Badge>}
        </div>
        {actions}
      </div>
      <div className="mt-3 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {fields.map((f) => (
          <div key={f.label} className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{f.label}</p>
            <p className="text-sm font-medium text-foreground truncate">{f.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default PatientDetailsBar;
import { supabase } from "@/integrations/supabase/client";

export type TemplateKind = "diagnosis" | "note" | "instruction";

export interface SurgicalTemplate {
  id: string;
  kind: TemplateKind;
  label: string;
  content: string;
  specialty: string | null;
  procedureKeyword: string | null;
  sortOrder: number;
  hospitalId: string | null;
}

export interface SuggestionGroup {
  title: string;
  items: { label: string; content: string }[];
}

const mapRow = (r: any): SurgicalTemplate => ({
  id: r.id,
  kind: r.kind,
  label: r.label,
  content: r.content,
  specialty: r.specialty,
  procedureKeyword: r.procedure_keyword,
  sortOrder: r.sort_order ?? 0,
  hospitalId: r.hospital_id ?? null,
});

/** Loose match between a free-text specialty and a template specialty. */
export const specialtyMatches = (a?: string | null, b?: string | null) => {
  const x = (a || "").toLowerCase().trim();
  const y = (b || "").toLowerCase().trim();
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const stem = y.replace(/(ics|ology|logy|y|s)$/i, "");
  return stem.length > 4 && x.includes(stem);
};

const procedureMatches = (procedure: string, keyword?: string | null) => {
  const k = (keyword || "").toLowerCase().trim();
  if (!k) return false;
  return procedure.toLowerCase().includes(k);
};

export const surgicalTemplateService = {
  async list(kind: TemplateKind): Promise<SurgicalTemplate[]> {
    const { data, error } = await supabase
      .from("surgical_templates" as any)
      .select("*")
      .eq("kind", kind)
      .eq("is_active", true)
      .order("sort_order");
    if (error) throw error;
    return ((data as any[]) || []).map(mapRow);
  },

  /** Recent + frequent values previously entered by clinicians on surgical cases. */
  async history(field: "pre_op_diagnosis" | "procedure_name"): Promise<{ recent: string[]; frequent: string[] }> {
    const { data } = await supabase
      .from("surgical_cases")
      .select(`${field}, created_at`)
      .order("created_at", { ascending: false })
      .limit(200);
    const values = ((data as any[]) || [])
      .map((r) => (r?.[field] || "").toString().trim())
      .filter(Boolean);
    const recent: string[] = [];
    const counts = new Map<string, number>();
    for (const v of values) {
      const key = v.toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
      if (!recent.some((r) => r.toLowerCase() === key)) recent.push(v);
    }
    const seen = new Map<string, string>();
    for (const v of values) if (!seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
    const frequent = [...counts.entries()]
      .filter(([, c]) => c > 1)
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => seen.get(k)!)
      .filter(Boolean);
    return { recent: recent.slice(0, 8), frequent: frequent.slice(0, 8) };
  },
};

/**
 * Priority: procedure-specific → specialty → hospital-configured → recent → general.
 * Returns non-empty groups only; the caller always keeps free-text entry available.
 */
export function buildGroups(
  templates: SurgicalTemplate[],
  opts: { procedure?: string; specialty?: string | null; recent?: string[]; frequent?: string[] }
): SuggestionGroup[] {
  const procedure = (opts.procedure || "").trim();
  const used = new Set<string>();
  const take = (rows: SurgicalTemplate[]) =>
    rows
      .filter((t) => !used.has(t.content.toLowerCase()))
      .map((t) => {
        used.add(t.content.toLowerCase());
        return { label: t.label, content: t.content };
      });

  const byProcedure = procedure ? templates.filter((t) => procedureMatches(procedure, t.procedureKeyword)) : [];
  const bySpecialty = templates.filter((t) => !t.procedureKeyword && specialtyMatches(opts.specialty, t.specialty));
  const byHospital = templates.filter((t) => t.hospitalId && !t.procedureKeyword && !t.specialty);
  const general = templates.filter((t) => !t.hospitalId && !t.procedureKeyword && !t.specialty);

  const groups: SuggestionGroup[] = [
    { title: "For this procedure", items: take(byProcedure) },
    { title: "Specialty", items: take(bySpecialty) },
    { title: "Hospital templates", items: take(byHospital) },
    {
      title: "Recent",
      items: take((opts.recent || []).map((v) => ({ label: v, content: v } as any)) as SurgicalTemplate[]),
    },
    {
      title: "Frequent",
      items: take((opts.frequent || []).map((v) => ({ label: v, content: v } as any)) as SurgicalTemplate[]),
    },
    { title: "General", items: take(general) },
  ];
  return groups.filter((g) => g.items.length > 0);
}

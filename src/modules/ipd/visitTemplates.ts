// Specialty-aware smart templates for IPD Doctor Visit Notes.
// Purely presentational helpers — suggestions are optional, doctors may type freely.

export interface VisitTemplate {
  key: string;
  label: string;
  icon: string;
  /** Section headings inserted into the notes textarea. */
  fields: string[];
}

export const GENERAL_NOTES_TEMPLATE: VisitTemplate = {
  key: "general-notes",
  label: "General Notes",
  icon: "📝",
  fields: ["Notes"],
};

export const VISIT_TEMPLATES: VisitTemplate[] = [
  { key: "orthopedics", label: "Orthopedics", icon: "🦴", fields: ["Pain Location", "Injury/Trauma", "Swelling", "Movement", "Fracture", "Assessment", "Plan"] },
  { key: "cardiology", label: "Cardiology", icon: "❤️", fields: ["Symptoms", "Vitals", "ECG/Key Findings", "Assessment", "Plan"] },
  { key: "pediatrics", label: "Pediatrics", icon: "👶", fields: ["Symptoms", "Temperature", "Feeding", "Examination", "Assessment", "Plan"] },
  { key: "general-medicine", label: "General Medicine", icon: "🩺", fields: ["Symptoms", "Examination", "Assessment", "Treatment", "Plan"] },
  { key: "obstetrics", label: "Obstetrics & Gynaecology", icon: "🤰", fields: ["Symptoms", "Obstetric History", "Per Abdomen", "Fetal Status", "Assessment", "Plan"] },
  { key: "surgery", label: "General Surgery", icon: "🔪", fields: ["Complaints", "Wound/Site Status", "Drain/Output", "Examination", "Assessment", "Plan"] },
  { key: "neurology", label: "Neurology", icon: "🧠", fields: ["Symptoms", "GCS/Consciousness", "Neuro Examination", "Assessment", "Plan"] },
  { key: "pulmonology", label: "Pulmonology", icon: "🫁", fields: ["Symptoms", "SpO2/Respiratory Rate", "Chest Examination", "Assessment", "Plan"] },
  { key: "nephrology", label: "Nephrology", icon: "🧫", fields: ["Symptoms", "Urine Output", "Fluid Balance", "Assessment", "Plan"] },
  { key: "dermatology", label: "Dermatology", icon: "🧴", fields: ["Lesion Site", "Appearance", "Symptoms", "Assessment", "Plan"] },
  { key: "ent", label: "ENT", icon: "👂", fields: ["Symptoms", "ENT Examination", "Assessment", "Plan"] },
  { key: "ophthalmology", label: "Ophthalmology", icon: "👁️", fields: ["Symptoms", "Vision", "Eye Examination", "Assessment", "Plan"] },
  { key: "psychiatry", label: "Psychiatry", icon: "🧩", fields: ["Presenting Complaints", "Mental Status", "Risk Assessment", "Assessment", "Plan"] },
  { key: "oncology", label: "Oncology", icon: "🎗️", fields: ["Symptoms", "Cycle/Regimen", "Toxicity", "Assessment", "Plan"] },
  { key: "gastroenterology", label: "Gastroenterology", icon: "🥼", fields: ["Symptoms", "Abdomen Examination", "Bowel/Stool", "Assessment", "Plan"] },
];

const MATCHERS: Array<{ key: string; patterns: RegExp }> = [
  { key: "orthopedics", patterns: /ortho|bone|joint|spine|trauma/i },
  { key: "cardiology", patterns: /cardio|heart|cardiac/i },
  { key: "pediatrics", patterns: /pediatr|paediatr|child|neonat|nicu/i },
  { key: "obstetrics", patterns: /obstetr|gyn|gynae|maternity/i },
  { key: "surgery", patterns: /surg/i },
  { key: "neurology", patterns: /neuro/i },
  { key: "pulmonology", patterns: /pulmo|respir|chest|tb\b/i },
  { key: "nephrology", patterns: /nephro|renal|kidney|dialysis|urolog/i },
  { key: "dermatology", patterns: /derma|skin|cosmet/i },
  { key: "ent", patterns: /ent\b|otorhino|ear|nose|throat/i },
  { key: "ophthalmology", patterns: /ophthal|eye|optom/i },
  { key: "psychiatry", patterns: /psych/i },
  { key: "oncology", patterns: /onco|cancer|hemat|haemat/i },
  { key: "gastroenterology", patterns: /gastro|hepat|liver/i },
  { key: "general-medicine", patterns: /general|medicine|physician|internal|md\b/i },
];

/** Resolve a specialty/department string to its best-fit template. */
export function templateForSpecialty(specialty?: string | null): VisitTemplate {
  const s = (specialty || "").trim();
  if (s) {
    const hit = MATCHERS.find((m) => m.patterns.test(s));
    if (hit) return VISIT_TEMPLATES.find((t) => t.key === hit.key)!;
  }
  return VISIT_TEMPLATES.find((t) => t.key === "general-medicine")!;
}

/** Build the pre-formatted note scaffold for a template. */
export function buildTemplateText(template: VisitTemplate): string {
  if (template.key === GENERAL_NOTES_TEMPLATE.key) return "";
  return template.fields.map((f) => `${f}: `).join("\n");
}

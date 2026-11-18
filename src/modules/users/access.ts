// Module access rules shared by the sidebar, dashboard, route guard and staff-login forms.
// The server (database function) holds the authoritative allowlist; keep this list identical to it.
export const ASSIGNABLE_MODULE_IDS = [
  "patient-registration", "clinic-management", "day-care", "ipd", "accounts", "insurance",
  "diagnostics", "inventory", "pharmacy", "staff-payroll", "follow-up-care",
] as const;

/** Modules only hospital administrators / super admins may open, regardless of grants. */
export const ADMIN_ONLY_MODULE_IDS = ["users-roles", "hospital-setup", "support"] as const;

export const MANAGEABLE_ROLES = [
  { value: "doctor", label: "Doctor" },
  { value: "nurse", label: "Nurse" },
  { value: "lab_technician", label: "Lab Technician" },
  { value: "pharmacist", label: "Pharmacist" },
  { value: "receptionist", label: "Receptionist" },
  { value: "staff", label: "Staff" },
] as const;

export const MIN_PASSWORD_LENGTH = 8;

export function canOpenModule(moduleId: string, opts: { isHospitalAdmin: boolean; isSuperAdmin: boolean; allowedModules: string[] }): boolean {
  if (opts.isHospitalAdmin || opts.isSuperAdmin) return true;
  if ((ADMIN_ONLY_MODULE_IDS as readonly string[]).includes(moduleId)) return false;
  return opts.allowedModules.includes(moduleId);
}

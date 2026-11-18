// Pure request validation for hospital-user management. No runtime-specific imports so it is unit-testable.
export const MANAGEABLE_ROLES = ["doctor", "nurse", "lab_technician", "pharmacist", "receptionist", "staff"] as const;
export const ASSIGNABLE_MODULES = [
  "patient-registration", "clinic-management", "day-care", "ipd", "accounts", "insurance",
  "diagnostics", "inventory", "pharmacy", "staff-payroll", "follow-up-care",
] as const;
export const MIN_PASSWORD_LENGTH = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ValidationError extends Error {}

export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export function resolveHospital(adminHospitalIds: string[], requested: string | null | undefined): string {
  if (requested) {
    if (!isUuid(requested) || !adminHospitalIds.includes(requested)) throw new ValidationError("Access denied: not an administrator of that hospital");
    return requested;
  }
  if (adminHospitalIds.length === 1) return adminHospitalIds[0];
  if (adminHospitalIds.length === 0) throw new ValidationError("Access denied: hospital administrator role required");
  throw new ValidationError("Select a hospital: this account administers more than one hospital (hospital_id is required)");
}

export function validatePassword(password: unknown): string {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) throw new ValidationError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  if (password.length > 72) throw new ValidationError("Password must be at most 72 characters");
  return password;
}

export function validateRole(role: unknown): string {
  if (typeof role !== "string" || !(MANAGEABLE_ROLES as readonly string[]).includes(role)) throw new ValidationError(`Invalid role. Must be one of: ${MANAGEABLE_ROLES.join(", ")}`);
  return role;
}

export function validateModules(modules: unknown): string[] {
  if (modules == null) return [];
  if (!Array.isArray(modules)) throw new ValidationError("module_permissions must be a list");
  const out: string[] = [];
  for (const m of modules) {
    if (typeof m !== "string" || !(ASSIGNABLE_MODULES as readonly string[]).includes(m)) throw new ValidationError(`Invalid module: ${String(m)}`);
    if (!out.includes(m)) out.push(m);
  }
  return out;
}

export function optionalText(v: unknown, max: number, field: string): string | null {
  if (v == null) return null;
  if (typeof v !== "string") throw new ValidationError(`Invalid ${field}`);
  const t = v.trim();
  if (t.length > max) throw new ValidationError(`${field} must be at most ${max} characters`);
  return t;
}

export function validateCreate(body: any) {
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) throw new ValidationError("A valid email is required");
  return {
    email,
    password: validatePassword(body?.password),
    role: validateRole(body?.role),
    full_name: optionalText(body?.full_name, 120, "full_name"),
    phone: optionalText(body?.phone, 20, "phone"),
    modules: validateModules(body?.module_permissions),
  };
}

export function validateUpdate(body: any) {
  return {
    expected_role: body?.expected_role == null ? null : validateRole(body.expected_role),
    role: body?.role == null || body.role === "" ? null : validateRole(body.role),
    full_name: optionalText(body?.full_name, 120, "full_name"),
    phone: optionalText(body?.phone, 20, "phone"),
    modules: body?.module_permissions === undefined ? null : validateModules(body.module_permissions),
  };
}

export function validateReason(reason: unknown): string {
  const r = typeof reason === "string" ? reason.trim() : "";
  if (r.length < 3 || r.length > 300) throw new ValidationError("A reason (3–300 characters) is required");
  return r;
}

import { supabase } from "@/integrations/supabase/client";

export interface ExternalPractitioner {
  id: string;
  fullName: string;
  qualification?: string | null;
  registrationNo?: string | null;
  mobile?: string | null;
  organization?: string | null;
  notes?: string | null;
  roleTag: string;
  isActive: boolean;
}

const map = (r: any): ExternalPractitioner => ({
  id: r.id,
  fullName: r.full_name,
  qualification: r.qualification,
  registrationNo: r.registration_no,
  mobile: r.mobile,
  organization: r.organization,
  notes: r.notes,
  roleTag: r.role_tag,
  isActive: r.is_active,
});

export const externalPractitionerService = {
  async list(roleTag = "Anaesthetist"): Promise<ExternalPractitioner[]> {
    const { data, error } = await supabase
      .from("external_practitioners")
      .select("*")
      .eq("role_tag", roleTag)
      .eq("is_active", true)
      .order("full_name");
    if (error) throw error;
    return (data || []).map(map);
  },

  /** Creates the directory record, or returns the existing one when it is a duplicate. */
  async create(
    payload: {
      fullName: string;
      qualification?: string;
      registrationNo?: string;
      mobile?: string;
      organization?: string;
      notes?: string;
    },
    roleTag = "Anaesthetist",
  ): Promise<ExternalPractitioner> {
    const name = payload.fullName.trim();
    const mobile = (payload.mobile || "").trim();

    const existing = await supabase
      .from("external_practitioners")
      .select("*")
      .eq("role_tag", roleTag)
      .ilike("full_name", name)
      .limit(20);
    const dup = (existing.data || []).find(
      (r: any) => (r.mobile || "").trim() === mobile,
    );
    if (dup) return map(dup);

    const { data: auth } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from("external_practitioners")
      .insert({
        full_name: name,
        qualification: payload.qualification?.trim() || null,
        registration_no: payload.registrationNo?.trim() || null,
        mobile: mobile || null,
        organization: payload.organization?.trim() || null,
        notes: payload.notes?.trim() || null,
        role_tag: roleTag,
        created_by: auth?.user?.id ?? null,
      } as any)
      .select()
      .single();
    if (error) throw error;
    return map(data);
  },
};

/** Display label stored on the case, so historical records stay readable. */
export function externalLabel(p: ExternalPractitioner): string {
  return p.qualification ? `${p.fullName} (${p.qualification})` : p.fullName;
}

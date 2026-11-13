import { supabase } from "@/integrations/supabase/client";
import { snakeToCamel, camelToSnake } from "@/lib/caseConverter";
import type { LabTestCatalogItem, LabOrder, LabResult, LabOrderInsert, LabTestParameter, ParameterRange, ParameterSaveInput } from "./types";

export const diagnosticsService = {
  // ─── Test Catalog ───
  async getTestCatalog(): Promise<LabTestCatalogItem[]> {
    const [own, master, overrides] = await Promise.all([
      supabase
        .from("lab_test_catalog")
        .select("*, lab_test_parameters(*, lab_test_parameter_ranges(*))")
        .order("name"),
      (supabase.from("lab_test_master" as any) as any).select("*").eq("is_active", true).order("name"),
      (supabase.from("hospital_lab_test_overrides" as any) as any).select("*"),
    ]);
    const { data, error } = own;
    if (error) throw error;
    if (master.error) throw master.error;
    if (overrides.error) throw overrides.error;
    const hospitalTests = (data || []).map((d: any) => ({
      ...snakeToCamel(d),
      isMaster: false,
      testType: d.test_type === "panel" ? "panel" : "single",
      sampleType: d.sample_type || "",
      tatHours: d.tat_hours ?? null,
      description: d.description || "",
      parameters: (d.lab_test_parameters || [])
        .slice()
        .sort((a: any, b: any) => (a.display_order ?? 0) - (b.display_order ?? 0))
        .map((p: any) => ({
        id: p.id,
        testId: p.test_id,
        name: p.name,
        unit: p.unit || "",
        resultType: p.result_type || "numeric",
        displayOrder: p.display_order ?? 0,
        ranges: (p.lab_test_parameter_ranges || []).map((r: any) => ({
          id: r.id,
          parameterId: r.parameter_id,
          sex: r.sex || "any",
          minAge: r.min_age,
          maxAge: r.max_age,
          normalRange: r.normal_range || "",
        })),
      })),
    })) as LabTestCatalogItem[];

    const overrideMap = new Map<string, any>(
      (((overrides as any)?.data as any[]) || []).map((o: any) => [o.master_test_id, o])
    );
    const ownKeys = new Set(
      hospitalTests.map((t: any) => `${(t.name || "").toLowerCase()}|${t.category}`)
    );

    const masterTests = (((master as any)?.data as any[]) || [])
      .filter((m: any) => {
        const ov = overrideMap.get(m.id);
        if (ov?.is_hidden) return false;
        return !ownKeys.has(`${(m.name || "").toLowerCase()}|${m.category}`);
      })
      .map((m: any) => {
        const ov = overrideMap.get(m.id);
        return {
          id: m.id,
          hospital_id: "",
          name: m.name,
          category: m.category,
          price: Number(ov?.price ?? m.price ?? 0),
          isFavorite: !!ov?.is_favorite,
          isMaster: true,
          testType: m.test_type === "panel" ? "panel" : "single",
          sampleType: m.sample_type || "",
          tatHours: m.tat_hours ?? null,
          description: m.description || "",
          created_at: m.created_at,
          parameters: (m.parameters || []).map((p: any, pi: number) => ({
            id: `${m.id}-p${pi}`,
            testId: m.id,
            name: p.name,
            unit: p.unit || "",
            resultType: p.result_type || "numeric",
            displayOrder: p.display_order ?? pi,
            ranges: (p.ranges || []).map((r: any, ri: number) => ({
              id: `${m.id}-p${pi}-r${ri}`,
              parameterId: `${m.id}-p${pi}`,
              sex: r.sex || "any",
              minAge: r.min_age ?? null,
              maxAge: r.max_age ?? null,
              normalRange: r.normal_range || "",
            })),
          })),
        } as any as LabTestCatalogItem;
      });

    return [...hospitalTests, ...masterTests].sort((a: any, b: any) =>
      (a.name || "").localeCompare(b.name || "")
    );
  },

  // ─── Shared master library helpers ───
  async getMasterTest(id: string): Promise<any | null> {
    const { data } = await (supabase.from("lab_test_master" as any) as any)
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return data || null;
  },

  async setMasterOverride(
    masterTestId: string,
    patch: { price?: number; is_favorite?: boolean; is_hidden?: boolean }
  ): Promise<void> {
    const table = () => supabase.from("hospital_lab_test_overrides" as any) as any;
    const { data: existing } = await table().select("id").eq("master_test_id", masterTestId).maybeSingle();
    if (existing?.id) {
      const { error } = await table().update(patch).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await table().insert({ master_test_id: masterTestId, ...patch });
      if (error) throw error;
    }
  },

  /** Copies a shared master test into this hospital's own catalog so it can be customised. */
  async cloneMasterTest(master: any, updates: any, parameters?: ParameterSaveInput[]): Promise<string> {
    const { data, error } = await supabase
      .from("lab_test_catalog")
      .insert({
        name: updates?.name ?? master.name,
        category: updates?.category ?? master.category,
        price: updates?.price ?? master.price ?? 0,
        is_favorite: updates?.isFavorite ?? false,
        test_type: updates?.testType ?? master.test_type ?? "single",
        sample_type: updates?.sampleType ?? master.sample_type ?? null,
        tat_hours: updates?.tatHours ?? master.tat_hours ?? null,
        description: updates?.description ?? master.description ?? null,
      } as any)
      .select()
      .single();
    if (error) throw error;

    const params: ParameterSaveInput[] =
      parameters ??
      ((master.parameters || []) as any[]).map((p: any, pi: number) => ({
        name: p.name,
        unit: p.unit || "",
        result_type: p.result_type || "numeric",
        display_order: p.display_order ?? pi,
        ranges: (p.ranges || []).map((r: any) => ({
          sex: r.sex || "any",
          min_age: r.min_age ?? null,
          max_age: r.max_age ?? null,
          normal_range: r.normal_range || "",
        })),
      }));
    if (params.length > 0) await diagnosticsService.saveTestParameters(data.id, params);
    await diagnosticsService.setMasterOverride(master.id, { is_hidden: true });
    return data.id;
  },

  async createTestCatalogItem(item: Partial<LabTestCatalogItem>): Promise<LabTestCatalogItem> {
    const { parameters, ...rest } = item as any;
    const { data, error } = await supabase
      .from("lab_test_catalog")
      .insert(camelToSnake(rest) as any)
      .select()
      .single();
    if (error) throw error;
    return snakeToCamel(data) as LabTestCatalogItem;
  },

  async updateTestCatalogItem(id: string, updates: Partial<LabTestCatalogItem>): Promise<{ id: string; cloned: boolean }> {
    const { parameters, ...rest } = updates as any;
    const master = await diagnosticsService.getMasterTest(id);
    if (master) {
      const newId = await diagnosticsService.cloneMasterTest(master, rest, parameters);
      return { id: newId, cloned: true };
    }
    const { error } = await supabase
      .from("lab_test_catalog")
      .update(camelToSnake(rest) as any)
      .eq("id", id);
    if (error) throw error;
    return { id, cloned: false };
  },

  async toggleFavorite(id: string, isFavorite: boolean): Promise<void> {
    const master = await diagnosticsService.getMasterTest(id);
    if (master) {
      await diagnosticsService.setMasterOverride(id, { is_favorite: isFavorite });
      return;
    }
    const { error } = await supabase
      .from("lab_test_catalog")
      .update({ is_favorite: isFavorite } as any)
      .eq("id", id);
    if (error) throw error;
  },

  async deleteTestCatalogItem(id: string): Promise<void> {
    const master = await diagnosticsService.getMasterTest(id);
    if (master) {
      // Never delete shared data — hide it for this hospital only
      await diagnosticsService.setMasterOverride(id, { is_hidden: true });
      return;
    }
    // Delete parameters (cascades to ranges), composite items, then the test
    await Promise.all([
      supabase.from("lab_test_parameters").delete().eq("test_id", id),
      supabase.from("composite_test_items").delete().eq("parent_test_id", id),
      supabase.from("composite_test_items").delete().eq("child_test_id", id),
    ]);
    const { error } = await supabase.from("lab_test_catalog").delete().eq("id", id);
    if (error) throw error;
  },

  // ─── Test Parameters with Ranges ───
  async saveTestParameters(testId: string, params: ParameterSaveInput[]): Promise<void> {
    // Delete existing parameters (cascades to ranges)
    await supabase.from("lab_test_parameters").delete().eq("test_id", testId);
    if (params.length === 0) return;

    // Insert parameters one at a time to get IDs back for ranges
    for (let pi = 0; pi < params.length; pi += 1) {
      const p = params[pi];
      const { data: paramData, error: paramError } = await supabase
        .from("lab_test_parameters")
        .insert({
          test_id: testId,
          name: p.name,
          unit: p.unit || "",
          result_type: (p as any).result_type || "numeric",
          display_order: (p as any).display_order ?? pi,
        } as any)
        .select()
        .single();
      if (paramError) throw paramError;

      // Insert ranges for this parameter
      if (p.ranges.length > 0) {
        const rangeRows = p.ranges.map((r) => ({
          parameter_id: paramData.id,
          sex: r.sex || "any",
          min_age: r.min_age ?? null,
          max_age: r.max_age ?? null,
          normal_range: r.normal_range || "",
        }));
        const { error: rangeError } = await supabase
          .from("lab_test_parameter_ranges")
          .insert(rangeRows as any);
        if (rangeError) throw rangeError;
      }
    }
  },

  // ─── Lab Orders ───
  async getLabOrders(filters?: { status?: string; category?: string; appointmentId?: string }): Promise<LabOrder[]> {
    let query = supabase
      .from("lab_orders")
      .select("*, lab_results(*)")
      .order("ordered_at", { ascending: false });
    if (filters?.status) query = query.eq("status", filters.status);
    if (filters?.category) query = query.eq("category", filters.category);
    if (filters?.appointmentId) query = query.eq("appointment_id", filters.appointmentId);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map((d: any) => ({
      ...snakeToCamel(d),
      patientAge: d.patient_age,
      patientGender: d.patient_gender,
      patientMobile: d.patient_mobile,
      patientAddress: d.patient_address,
      results: (d.lab_results || []).map((r: any) => snakeToCamel(r)),
    })) as LabOrder[];
  },

  async createLabOrder(order: LabOrderInsert): Promise<LabOrder> {
    const { data, error } = await supabase
      .from("lab_orders")
      .insert(camelToSnake(order) as any)
      .select()
      .single();
    if (error) throw error;
    return snakeToCamel(data) as LabOrder;
  },

  async updateLabOrderStatus(id: string, status: string, extraFields?: Record<string, any>): Promise<void> {
    const updates: any = { status, ...extraFields };
    if (status === "Sample Collected") updates.sample_collected_at = new Date().toISOString();
    if (status === "Completed") updates.completed_at = new Date().toISOString();
    const { error } = await supabase.from("lab_orders").update(updates).eq("id", id);
    if (error) throw error;
  },

  /** Cancels a lab order — never deletes it. Keeps full audit trail. */
  async cancelLabOrder(params: {
    id: string;
    reason: string;
    cancelledBy: string;
    refundStatus?: string | null;
  }): Promise<void> {
    const { error } = await (supabase.from("lab_orders") as any)
      .update({
        status: "Cancelled",
        cancelled_at: new Date().toISOString(),
        cancelled_by: params.cancelledBy,
        cancellation_reason: params.reason,
        refund_status: params.refundStatus ?? null,
      })
      .eq("id", params.id)
      .in("status", ["Ordered", "Sample Collected", "In Progress"]);
    if (error) throw error;
  },


  async updateLabOrderPayment(
    id: string,
    paymentMode: "Cash" | "UPI" | "Card" | "Credit",
    price?: number
  ): Promise<void> {
    const patch: any = {
      payment_status: paymentMode === "Credit" ? "Credit" : "Paid",
      payment_mode: paymentMode,
    };
    if (typeof price === "number" && price >= 0) patch.price = price;
    const { error } = await supabase.from("lab_orders").update(patch).eq("id", id);
    if (error) throw error;
  },

  async saveResults(labOrderId: string, results: Omit<LabResult, "id" | "lab_order_id" | "hospital_id">[], reportNotes?: string, reportFileUrl?: string, reportFileName?: string): Promise<void> {
    await supabase.from("lab_results").delete().eq("lab_order_id", labOrderId);
    if (results.length > 0) {
      const rows = results.map((r) => ({ ...camelToSnake(r), lab_order_id: labOrderId }));
      const { error } = await supabase.from("lab_results").insert(rows as any);
      if (error) throw error;
    }
    const updateData: any = {
      report_notes: reportNotes ?? "",
      status: "Completed",
      completed_at: new Date().toISOString(),
    };
    if (reportFileUrl) updateData.report_file_url = reportFileUrl;
    if (reportFileName) updateData.report_file_name = reportFileName;
    const { error: updateError } = await supabase.from("lab_orders").update(updateData).eq("id", labOrderId);
    if (updateError) throw updateError;
  },
};

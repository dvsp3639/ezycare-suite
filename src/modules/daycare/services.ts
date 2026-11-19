import { supabase } from "@/integrations/supabase/client";
import { snakeToCamel, camelToSnake } from "@/lib/caseConverter";
import type { DayCareTreatment, DayCareSession, DayCareSessionTreatment, DayCareBill, DayCareBillItem } from "./types";

export const daycareService = {
  async getTreatments(): Promise<DayCareTreatment[]> {
    const { data, error } = await supabase
      .from("daycare_treatments")
      .select("*, daycare_treatment_consumables(*)" as any)
      .order("name");
    if (error) throw error;
    return (data || []).map((t: any) => ({
      ...snakeToCamel(t),
      consumables: snakeToCamel(t.daycare_treatment_consumables || []),
    })) as any as DayCareTreatment[];
  },

  async createTreatment(treatment: Partial<DayCareTreatment>): Promise<DayCareTreatment> {
    const { data, error } = await supabase.from("daycare_treatments").insert(camelToSnake(treatment) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as DayCareTreatment;
  },

  async updateTreatment(id: string, updates: Partial<DayCareTreatment>): Promise<void> {
    const { error } = await supabase.from("daycare_treatments").update(camelToSnake(updates) as any).eq("id", id);
    if (error) throw error;
  },

  async deleteTreatment(id: string): Promise<void> {
    const { error } = await supabase.from("daycare_treatments").delete().eq("id", id);
    if (error) throw error;
  },

  async setTreatmentConsumables(
    treatmentId: string,
    hospitalId: string,
    consumables: { inventoryItemId?: string | null; itemName: string; qty: number; unitPrice: number; chargeSeparately: boolean }[],
  ): Promise<void> {
    const table = supabase.from("daycare_treatment_consumables" as any) as any;
    const { error: delError } = await table.delete().eq("treatment_id", treatmentId);
    if (delError) throw delError;
    if (!consumables.length) return;
    const { error } = await table.insert(
      consumables.map((c) => ({
        treatment_id: treatmentId,
        hospital_id: hospitalId,
        inventory_item_id: c.inventoryItemId || null,
        item_name: c.itemName,
        qty: c.qty,
        unit_price: c.unitPrice,
        charge_separately: c.chargeSeparately,
      })),
    );
    if (error) throw error;
  },

  async getSessions(date?: string, status?: string): Promise<DayCareSession[]> {
    let query = supabase
      .from("daycare_sessions")
      .select("*, daycare_session_treatments(*), daycare_bills(*, daycare_bill_items(*))")
      .order("created_at", { ascending: false });
    if (date) query = query.eq("session_date", date);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map((d: any) => ({
      ...snakeToCamel(d),
      treatments: snakeToCamel(d.daycare_session_treatments),
      bill: d.daycare_bills?.[0] ? {
        ...snakeToCamel(d.daycare_bills[0]),
        items: snakeToCamel(d.daycare_bills[0].daycare_bill_items),
      } : undefined,
    })) as DayCareSession[];
  },

  async createSession(session: Partial<DayCareSession>): Promise<DayCareSession> {
    const { data, error } = await supabase.from("daycare_sessions").insert(camelToSnake(session) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as DayCareSession;
  },

  async updateSession(id: string, updates: Partial<DayCareSession>): Promise<void> {
    const { error } = await supabase.from("daycare_sessions").update(camelToSnake(updates) as any).eq("id", id);
    if (error) throw error;
  },

  async addSessionTreatment(treatment: Partial<DayCareSessionTreatment>): Promise<DayCareSessionTreatment> {
    const { data, error } = await supabase.from("daycare_session_treatments").insert(camelToSnake(treatment) as any).select().single();
    if (error) throw error;
    return snakeToCamel(data) as DayCareSessionTreatment;
  },

  async updateSessionTreatment(id: string, updates: Partial<DayCareSessionTreatment>): Promise<void> {
    const { error } = await supabase.from("daycare_session_treatments").update(camelToSnake(updates) as any).eq("id", id);
    if (error) throw error;
  },

  async createBill(bill: Partial<DayCareBill>, items: Omit<DayCareBillItem, "id" | "bill_id" | "hospital_id">[]): Promise<DayCareBill> {
    // Validate the discount before writing anything so a rejected discount never leaves
    // a half-saved full-price bill behind.
    const discount = Number((bill as any).discount || 0);
    if (discount < 0) throw new Error("Discount cannot be negative");
    if (discount > 0) {
      const subtotal = Number((bill as any).subtotal || 0);
      if (discount > subtotal) throw new Error("Discount cannot exceed the bill subtotal");
      const hospitalId = (bill as any).hospital_id ?? (bill as any).hospitalId;
      const { data: isAdmin, error: roleError } = await supabase.rpc("daycare_is_billing_admin" as any, { _hospital_id: hospitalId });
      if (roleError) throw roleError;
      if (!isAdmin) throw new Error("Only a hospital administrator can apply a Day Care discount");
    }

    const { data: billData, error: billError } = await supabase
      .from("daycare_bills")
      .insert(camelToSnake(bill) as any)
      .select()
      .single();
    if (billError) throw billError;

    const discardBill = async () => {
      // Best effort: remove the still-pending, unpaid bill so a failure leaves nothing half-saved.
      await supabase.from("daycare_bills").delete().eq("id", billData.id);
    };

    if (items.length > 0) {
      const rows = items.map((item) => ({ ...camelToSnake(item), bill_id: billData.id }));
      const { error } = await supabase.from("daycare_bill_items").insert(rows as any);
      if (error) { await discardBill(); throw error; }
    }

    // The server re-checks discounts (administrator only, never above the subtotal).
    if (discount > 0) {
      const { error } = await supabase.from("daycare_bills").update({ discount } as any).eq("id", billData.id);
      if (error) { await discardBill(); throw error; }
    }

    return snakeToCamel(billData) as DayCareBill;
  },

  async updateBill(id: string, updates: Partial<DayCareBill>): Promise<void> {
    const { error } = await supabase.from("daycare_bills").update(camelToSnake(updates) as any).eq("id", id);
    if (error) throw error;
  },

  /**
   * Collects payment for one Day Care bill and locks it: the bill's items are
   * stamped with the bill id so they can never be edited or re-billed. Any item
   * added afterwards lands on a new supplementary bill for the same case.
   */
  async markBillPaid(billId: string, paymentMode: string): Promise<any> {
    const { data, error } = await (supabase.rpc as any)("daycare_mark_bill_paid", {
      _bill_id: billId,
      _payment_mode: paymentMode,
    });
    if (error) throw error;
    return data;
  },

  /**
   * Collects a payment (single or split across modes, full or partial) against
   * one Day Care bill. The bill's items are locked only once it is fully paid.
   */
  async collectPayment(
    billId: string,
    payments: { mode: string; amount: number; reference?: string }[],
    clientTxnId?: string,
  ): Promise<{ amount_paid: number; balance: number; payment_status: string; duplicate?: boolean }> {
    const { data, error } = await (supabase.rpc as any)("daycare_collect_payment", {
      _bill_id: billId,
      _payments: payments.map((p) => ({ mode: p.mode, amount: p.amount, reference: p.reference || "" })),
      _client_txn_id: clientTxnId || null,
    });
    if (error) throw error;
    return data as any;
  },


  // ---- Case items (unified treatment / medicine / lab / consumable list) ----
  async getSession(id: string): Promise<any | null> {
    const { data, error } = await supabase
      .from("daycare_sessions")
      .select("*, daycare_bills(*, daycare_bill_items(*))")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const allBills = [...((data as any).daycare_bills || [])].sort(
      (a: any, b: any) => (a.bill_seq || 1) - (b.bill_seq || 1),
    );
    // The "current" bill is the open (unpaid) one; paid bills stay locked as history.
    const bill = allBills.find((b: any) => b.payment_status !== "Paid") || allBills[allBills.length - 1];
    const row: any = data;

    // Patient identity is owned by the patient master record — backfill missing
    // age / gender / mobile so Day Care, Pharmacy and Diagnostics show the same details.
    if (row.registration_number && (row.age == null || !row.gender || !row.mobile || !row.patient_id)) {
      const { data: patient } = await supabase
        .from("patients")
        .select("id, age, gender, mobile, name")
        .eq("registration_number", row.registration_number)
        .maybeSingle();
      if (patient) {
        const patch: any = {};
        if (row.patient_id == null && patient.id) patch.patient_id = patient.id;
        if (row.age == null && patient.age != null) patch.age = patient.age;
        if (!row.gender && patient.gender) patch.gender = patient.gender;
        if (!row.mobile && patient.mobile) patch.mobile = patient.mobile;
        if (Object.keys(patch).length) {
          Object.assign(row, patch);
          await supabase.from("daycare_sessions").update(patch).eq("id", id);
        }
      }
    }

    return {
      ...snakeToCamel(row),
      bill: bill ? { ...snakeToCamel(bill), items: snakeToCamel(bill.daycare_bill_items) } : undefined,
      bills: allBills.map((b: any) => ({ ...snakeToCamel(b), items: snakeToCamel(b.daycare_bill_items) })),
    };
  },

  async getCaseItems(sessionId: string): Promise<any[]> {
    const { data, error } = await (supabase.from("daycare_case_items" as any) as any)
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return snakeToCamel(data || []) as any[];
  },

  async addCaseItem(item: Record<string, any>): Promise<any> {
    const { data, error } = await (supabase.from("daycare_case_items" as any) as any)
      .insert(item)
      .select()
      .single();
    if (error) throw error;
    return snakeToCamel(data);
  },

  async deleteCaseItem(id: string): Promise<void> {
    const { error } = await (supabase.from("daycare_case_items" as any) as any).delete().eq("id", id);
    if (error) throw error;
  },

  // ---- Lab workflow (digital + paper/manual entry) ----
  /** Lab orders raised from this Day Care case (any source). */
  async getSessionLabOrders(sessionId: string): Promise<any[]> {
    const { data, error } = await (supabase.from("lab_orders") as any)
      .select("*, lab_results(*)")
      .eq("daycare_session_id", sessionId)
      .order("ordered_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((o: any) => ({
      ...snakeToCamel(o),
      results: snakeToCamel(o.lab_results || []),
    })) as any[];
  },

  /**
   * Creates a Day Care lab order + the matching case item (billing line) in one go.
   * Duplicate tests for the same case are blocked by a unique DB index.
   */
  async addLabTest(params: {
    sessionId: string;
    hospitalId: string;
    session: any;
    test: { id?: string | null; name: string; price: number; category?: string };
    orderedBy: string;
    orderSource: string;
  }): Promise<any> {
    const s = params.session || {};
    const { data: order, error } = await (supabase.from("lab_orders") as any)
      .insert({
        hospital_id: params.hospitalId,
        daycare_session_id: params.sessionId,
        test_name: params.test.name,
        category: params.test.category || "Blood",
        price: params.test.price || 0,
        status: "Ordered",
        payment_status: "Pending",
        ordered_by: params.orderedBy || "Day Care",
        order_source: params.orderSource,
        patient_source: "Day Care",
        patient_name: s.patientName || "",
        patient_reg_no: s.registrationNumber || "",
        patient_age: s.age ?? null,
        patient_gender: s.gender || null,
        patient_mobile: s.mobile || null,
        clinical_notes: s.diagnosis || "",
      })
      .select()
      .single();
    if (error) {
      if ((error as any).code === "23505") throw new Error("This test is already ordered for this case.");
      throw error;
    }

    const { error: itemError } = await (supabase.from("daycare_case_items" as any) as any).insert({
      session_id: params.sessionId,
      hospital_id: params.hospitalId,
      item_type: "investigation",
      name: params.test.name,
      ref_id: params.test.id || null,
      lab_order_id: order.id,
      qty: 1,
      // Lab charges are billed and collected in Diagnostics — never on the Day Care bill.
      unit_price: 0,
      total: 0,
      status: "Ordered",
    });
    if (itemError) {
      await (supabase.from("lab_orders") as any).delete().eq("id", order.id);
      throw itemError;
    }
    return snakeToCamel(order);
  },

  /** Removes a lab test from the case (only while the lab has not started work). */
  async removeLabTest(caseItemId: string, labOrderId?: string | null): Promise<void> {
    if (labOrderId) {
      const { error } = await (supabase.from("lab_orders") as any)
        .delete()
        .eq("id", labOrderId)
        .eq("status", "Ordered");
      if (error) throw error;
    }
    await daycareService.deleteCaseItem(caseItemId);
  },

  /** Lab technician lookup: active Day Care cases by name, reg. no. or mobile. */
  async markSessionLabOrdersPaid(sessionId: string, paymentMode: string): Promise<void> {
    const { error } = await (supabase.from("lab_orders") as any)
      .update({ payment_status: "Paid", payment_mode: `Day Care Bill (${paymentMode})` })
      .eq("daycare_session_id", sessionId)
      .neq("payment_status", "Paid");
    if (error) throw error;
  },

  async searchActiveSessions(query: string): Promise<any[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    // Strip filter-syntax characters and quote the value so search text can never alter the query.
    const safe = q.replace(/[^\p{L}\p{N}\s.\-\/]/gu, "").slice(0, 80);
    if (safe.trim().length < 2) return [];
    const like = `"%${safe}%"`;
    const { data, error } = await supabase
      .from("daycare_sessions")
      .select("*")
      .neq("status", "Completed")
      .or(`patient_name.ilike.${like},registration_number.ilike.${like},mobile.ilike.${like}`)
      .order("created_at", { ascending: false })
      .limit(15);
    if (error) throw error;
    return snakeToCamel(data || []) as any[];
  },

  // ---- Medicine workflow (stock-safe issue / return / exchange) ----
  async issueMedicine(params: { sessionId: string; medicineId: string; qty: number; unitPrice?: number | null }): Promise<any> {
    const { data, error } = await (supabase.rpc as any)("daycare_issue_medicine", {
      _session_id: params.sessionId,
      _medicine_id: params.medicineId,
      _qty: params.qty,
      _unit_price: params.unitPrice ?? null,
      _reference: "",
    });
    if (error) throw error;
    return data;
  },

  async returnMedicine(params: { caseItemId: string; qty: number; condition: "usable" | "damaged"; reason?: string }): Promise<any> {
    const { data, error } = await (supabase.rpc as any)("daycare_return_medicine", {
      _case_item_id: params.caseItemId,
      _qty: params.qty,
      _condition: params.condition,
      _reason: params.reason || "",
      _reference: "",
    });
    if (error) throw error;
    return data;
  },

  async exchangeMedicine(params: { caseItemId: string; qty: number; newMedicineId: string; condition: "usable" | "damaged"; reason?: string }): Promise<any> {
    const { data, error } = await (supabase.rpc as any)("daycare_exchange_medicine", {
      _case_item_id: params.caseItemId,
      _qty: params.qty,
      _new_medicine_id: params.newMedicineId,
      _condition: params.condition,
      _reason: params.reason || "",
    });
    if (error) throw error;
    return data;
  },

  async getMedicineTxns(sessionId: string): Promise<any[]> {
    const { data, error } = await (supabase.from("daycare_medicine_txns" as any) as any)
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return snakeToCamel(data || []) as any[];
  },

  /**
   * Sends Day Care medicines to Pharmacy as a linked order.
   * Nothing is billed in the Day Care case and no stock moves — the pharmacy
   * counter bills, collects payment and only then dispenses/deducts stock.
   */
  async sendMedicinesToPharmacy(
    sessionId: string,
    items: { medicineId?: string | null; medicineName: string; quantity: number; instructions?: string }[],
  ): Promise<{ order_id: string; items: number }> {
    const scope = `pharmacy:daycare-prescription:${sessionId}`;
    const requestId = sessionStorage.getItem(scope) || crypto.randomUUID();
    sessionStorage.setItem(scope,requestId);
    const { data, error } = await (supabase.rpc as any)("pharmacy_save_prescription", {
      _source:'Day Care',_encounter_id:sessionId,_diagnosis:'',_request_id:requestId,
      _items: items.map((i) => ({
        medicine_id: i.medicineId || null,
        medicine_name: i.medicineName,
        quantity: i.quantity,
        instructions: i.instructions || "",
      })),
    });
    if (error) throw error;
    sessionStorage.removeItem(scope);
    return data as any;
  },

  /** Pharmacy orders raised from this Day Care case (medicines are paid at the pharmacy counter). */
  async getSessionPharmacyOrders(sessionId: string): Promise<any[]> {
    const { data, error } = await (supabase.from("prescription_orders" as any) as any)
      .select("*, prescription_order_items(*), pharmacy_orders:pharmacy_order_id(id, invoice_no, net_amount, payment_mode, payment_status, amount_paid, payments, completed_at)")
      .eq("daycare_session_id", sessionId)
      .order("prescribed_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((o: any) => ({
      ...snakeToCamel(o),
      items: snakeToCamel(o.prescription_order_items || []),
      bill: o.pharmacy_orders ? snakeToCamel(o.pharmacy_orders) : null,
    })) as any[];
  },

  /** Recent + frequently used medicines for this hospital (RLS scopes rows automatically). */
  async getMedicineUsageStats(): Promise<{ recent: { id: string; name: string }[]; frequent: { id: string; name: string; count: number }[] }> {
    const { data, error } = await (supabase.from("daycare_medicine_txns" as any) as any)
      .select("medicine_id, medicine_name, txn_type, created_at")
      .eq("txn_type", "issue")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    const rows = (data || []).filter((r: any) => r.medicine_id);
    const recent: { id: string; name: string }[] = [];
    const seen = new Set<string>();
    const counts = new Map<string, { id: string; name: string; count: number }>();
    for (const r of rows) {
      if (!seen.has(r.medicine_id)) {
        seen.add(r.medicine_id);
        recent.push({ id: r.medicine_id, name: r.medicine_name });
      }
      const c = counts.get(r.medicine_id) || { id: r.medicine_id, name: r.medicine_name, count: 0 };
      c.count += 1;
      counts.set(r.medicine_id, c);
    }
    return {
      recent: recent.slice(0, 8),
      frequent: [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    };
  },

  /* ── Consumables: reuse the existing inventory stock engine (atomic RPCs) ── */

  /** Issues a consumable from inventory: deducts stock and adds the billing line. */
  async issueConsumable(params: {
    sessionId: string;
    inventoryItemId: string;
    qty: number;
    unitPrice?: number | null;
    name?: string | null;
  }): Promise<any> {
    const { data, error } = await (supabase.rpc as any)("daycare_issue_consumable", {
      _session_id: params.sessionId,
      _inventory_item_id: params.inventoryItemId,
      _qty: params.qty,
      _unit_price: params.unitPrice ?? null,
      _name: params.name ?? null,
    });
    if (error) throw error;
    return data;
  },

  /** Removes a consumable line, returning usable stock back to inventory. */
  async returnConsumable(caseItemId: string, condition: "usable" | "damaged" = "usable"): Promise<any> {
    const { data, error } = await (supabase.rpc as any)("daycare_return_consumable", {
      _case_item_id: caseItemId,
      _condition: condition,
    });
    if (error) throw error;
    return data;
  },
};

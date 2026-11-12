import { supabase } from "@/integrations/supabase/client";
export const ipdMonitoring = {
  async load(admissionId: string) {
    const results = await Promise.all([
      supabase.from("ipd_observations").select("*").eq("admission_id", admissionId).order("recorded_at", { ascending: false }),
      supabase.from("ipd_medication_administrations").select("*, prescription_order_items(medicine_name,dosage,route,frequency)").eq("admission_id", admissionId).order("scheduled_at", { ascending: false }),
      supabase.from("prescription_orders").select("*, prescription_order_items(*)").eq("admission_id", admissionId).neq("status", "Cancelled"),
    ]);
    for (const result of results) if (result.error) throw result.error;
    return { observations: results[0].data || [], administrations: results[1].data || [], orders: results[2].data || [] };
  },
  async observation(admissionId: string, values: Record<string, string>, key: string) {
    const { data, error } = await supabase.rpc("record_ipd_observation", { _admission_id: admissionId, _values: values, _request_id: key });
    if (error) throw error;
    return data;
  },
  async administration(admissionId: string, itemId: string, scheduledAt: string, status: string, reason: string, key: string) {
    const { data, error } = await supabase.rpc("record_ipd_medication_administration", { _admission_id: admissionId, _order_item_id: itemId, _scheduled_at: scheduledAt, _status: status, _reason: reason, _request_id: key });
    if (error) throw error;
    return data;
  },
};
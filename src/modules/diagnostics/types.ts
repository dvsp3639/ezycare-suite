// Diagnostics Module Types

export interface ParameterRange {
  id?: string;
  parameter_id?: string;
  sex: string; // "any" | "male" | "female"
  min_age: number | null;
  max_age: string | null;
  normal_range: string;
}

export interface LabTestParameter {
  id: string;
  test_id: string;
  name: string;
  unit: string;
  ranges: ParameterRange[];
}

export interface LabTestCatalogItem {
  id: string;
  hospital_id: string;
  name: string;
  category: "Blood" | "Urine" | "Radiology" | "Serology";
  price: number;
  isFavorite?: boolean;
  /** true when the test comes from the shared master library (not hospital-owned) */
  isMaster?: boolean;
  created_at: string;
  parameters?: LabTestParameter[];
}

export interface LabOrder {
  id: string;
  hospital_id: string;
  appointment_id: string | null;
  test_name: string;
  category: string;
  priority: "Routine" | "Urgent";
  status: "Ordered" | "Sample Collected" | "In Progress" | "Completed" | "Cancelled";
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  cancellation_reason?: string | null;
  refund_status?: string | null;

  price: number;
  payment_status: string;
  payment_mode: string | null;
  clinical_notes: string;
  ordered_by: string;
  patient_name: string;
  patient_reg_no: string;
  patient_age: number | null;
  patient_gender: string | null;
  patient_mobile: string | null;
  patient_address: string | null;
  patient_source?: string | null;
  sample_id?: string | null;
  sample_type?: string | null;
  report_id?: string | null;
  collected_by?: string | null;
  ordered_at: string;
  sample_collected_at: string | null;
  completed_at: string | null;
  report_notes: string;
  created_at: string;
  results?: LabResult[];
}

export interface LabResult {
  id: string;
  lab_order_id: string;
  parameter: string;
  value: string;
  unit: string;
  normal_range: string;
  is_abnormal: boolean;
}

export type LabOrderInsert = Omit<LabOrder, "id" | "created_at" | "hospital_id" | "results" | "patient_age" | "patient_gender" | "patient_mobile" | "patient_address"> & {
  hospital_id?: string;
  patient_age?: number | null;
  patient_gender?: string | null;
  patient_mobile?: string | null;
  patient_address?: string | null;
};

// Used when saving parameters (without id/test_id/hospital_id)
export interface ParameterSaveInput {
  name: string;
  unit: string;
  ranges: Omit<ParameterRange, "id" | "parameter_id">[];
}

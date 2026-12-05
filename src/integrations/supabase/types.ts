export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      ai_usage_events: {
        Row: {
          confidence_score: number | null
          correction_delta: Json | null
          created_at: string
          error_message: string | null
          feature: Database["public"]["Enums"]["ai_feature"]
          hospital_id: string | null
          id: string
          latency_ms: number | null
          metadata: NonNullable<Json>
          model: string | null
          status: Database["public"]["Enums"]["ai_event_status"]
          tokens_in: number | null
          tokens_out: number | null
          user_id: string | null
          was_corrected: boolean
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          correction_delta?: Json | null
          created_at?: string
          error_message?: string | null
          feature: Database["public"]["Enums"]["ai_feature"]
          hospital_id?: string | null
          id?: string
          latency_ms?: number | null
          metadata?: NonNullable<Json>
          model?: string | null
          status?: Database["public"]["Enums"]["ai_event_status"]
          tokens_in?: number | null
          tokens_out?: number | null
          user_id?: string | null
          was_corrected?: boolean
        }
        Update: {
          confidence_score?: number | null
          correction_delta?: Json | null
          created_at?: string
          error_message?: string | null
          feature?: Database["public"]["Enums"]["ai_feature"]
          hospital_id?: string | null
          id?: string
          latency_ms?: number | null
          metadata?: NonNullable<Json>
          model?: string | null
          status?: Database["public"]["Enums"]["ai_event_status"]
          tokens_in?: number | null
          tokens_out?: number | null
          user_id?: string | null
          was_corrected?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_events_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_reschedules: {
        Row: {
          appointment_id: string
          created_at: string
          doctor_name: string
          hospital_id: string
          id: string
          new_date: string
          new_time_slot: string
          new_token_no: number | null
          notify_status: string
          old_date: string
          old_time_slot: string
          old_token_no: number | null
          patient_name: string
          reason: string
          registration_number: string
          rescheduled_by: string | null
          rescheduled_by_name: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          created_at?: string
          doctor_name?: string
          hospital_id: string
          id?: string
          new_date: string
          new_time_slot?: string
          new_token_no?: number | null
          notify_status?: string
          old_date: string
          old_time_slot?: string
          old_token_no?: number | null
          patient_name?: string
          reason?: string
          registration_number?: string
          rescheduled_by?: string | null
          rescheduled_by_name?: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          doctor_name?: string
          hospital_id?: string
          id?: string
          new_date?: string
          new_time_slot?: string
          new_token_no?: number | null
          notify_status?: string
          old_date?: string
          old_time_slot?: string
          old_token_no?: number | null
          patient_name?: string
          reason?: string
          registration_number?: string
          rescheduled_by?: string | null
          rescheduled_by_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_reschedules_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_reschedules_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          appointment_date: string
          check_in_time: string | null
          chief_complaint: string | null
          consultation_fee: number | null
          created_at: string
          diagnosis: string | null
          doctor_name: string
          doctor_notes: string | null
          follow_up_date: string | null
          hospital_id: string
          id: string
          opd_type: string
          patient_id: string | null
          patient_name: string
          payment_mode: string | null
          payment_status: string | null
          registration_number: string
          status: string
          time_slot: string | null
          token_no: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_date?: string
          check_in_time?: string | null
          chief_complaint?: string | null
          consultation_fee?: number | null
          created_at?: string
          diagnosis?: string | null
          doctor_name: string
          doctor_notes?: string | null
          follow_up_date?: string | null
          hospital_id: string
          id?: string
          opd_type?: string
          patient_id?: string | null
          patient_name: string
          payment_mode?: string | null
          payment_status?: string | null
          registration_number: string
          status?: string
          time_slot?: string | null
          token_no: number
          updated_at?: string
        }
        Update: {
          appointment_date?: string
          check_in_time?: string | null
          chief_complaint?: string | null
          consultation_fee?: number | null
          created_at?: string
          diagnosis?: string | null
          doctor_name?: string
          doctor_notes?: string | null
          follow_up_date?: string | null
          hospital_id?: string
          id?: string
          opd_type?: string
          patient_id?: string | null
          patient_name?: string
          payment_mode?: string | null
          payment_status?: string | null
          registration_number?: string
          status?: string
          time_slot?: string | null
          token_no?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_records: {
        Row: {
          attendance_date: string
          check_in: string | null
          check_out: string | null
          created_at: string
          hospital_id: string
          hours_worked: number | null
          id: string
          notes: string | null
          overtime_hours: number | null
          staff_id: string
          staff_name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attendance_date?: string
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          hospital_id: string
          hours_worked?: number | null
          id?: string
          notes?: string | null
          overtime_hours?: number | null
          staff_id: string
          staff_name: string
          status?: string
        }
        Update: {
          attendance_date?: string
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          hospital_id?: string
          hours_worked?: number | null
          id?: string
          notes?: string | null
          overtime_hours?: number | null
          staff_id?: string
          staff_name?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      bed_transfers: {
        Row: {
          admission_id: string
          charge_per_day: number | null
          created_at: string
          from_bed: string
          from_bed_id: string | null
          from_ward: string
          from_ward_id: string | null
          hospital_id: string
          id: string
          notes: string | null
          patient_name: string
          reason: string | null
          to_bed: string
          to_bed_id: string | null
          to_ward: string
          to_ward_id: string | null
          transfer_date: string
          transferred_by: string | null
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          charge_per_day?: number | null
          created_at?: string
          from_bed: string
          from_bed_id?: string | null
          from_ward: string
          from_ward_id?: string | null
          hospital_id: string
          id?: string
          notes?: string | null
          patient_name: string
          reason?: string | null
          to_bed: string
          to_bed_id?: string | null
          to_ward: string
          to_ward_id?: string | null
          transfer_date?: string
          transferred_by?: string | null
        }
        Update: {
          admission_id?: string
          charge_per_day?: number | null
          created_at?: string
          from_bed?: string
          from_bed_id?: string | null
          from_ward?: string
          from_ward_id?: string | null
          hospital_id?: string
          id?: string
          notes?: string | null
          patient_name?: string
          reason?: string | null
          to_bed?: string
          to_bed_id?: string | null
          to_ward?: string
          to_ward_id?: string | null
          transfer_date?: string
          transferred_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bed_transfers_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bed_transfers_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      beds: {
        Row: {
          admission_id: string | null
          bed_number: string
          created_at: string
          hospital_id: string
          id: string
          patient_id: string | null
          status: string
          ward_id: string
        }
        ComputedFields: never
        Insert: {
          admission_id?: string | null
          bed_number: string
          created_at?: string
          hospital_id: string
          id?: string
          patient_id?: string | null
          status?: string
          ward_id: string
        }
        Update: {
          admission_id?: string | null
          bed_number?: string
          created_at?: string
          hospital_id?: string
          id?: string
          patient_id?: string | null
          status?: string
          ward_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beds_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beds_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beds_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beds_ward_id_fkey"
            columns: ["ward_id"]
            isOneToOne: false
            referencedRelation: "wards"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_master: {
        Row: {
          auto_daily: boolean
          billing_unit: string
          category: string
          code: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          default_rate: number
          description: string | null
          effective_from: string
          effective_to: string | null
          hospital_id: string
          id: string
          inventory_item_id: string | null
          is_active: boolean
          item_type: string
          name: string
          source_module: string
          tax_inclusive: boolean
          tax_rate: number
          updated_at: string
          updated_by: string | null
          updated_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          auto_daily?: boolean
          billing_unit?: string
          category?: string
          code?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          default_rate?: number
          description?: string | null
          effective_from?: string
          effective_to?: string | null
          hospital_id: string
          id?: string
          inventory_item_id?: string | null
          is_active?: boolean
          item_type?: string
          name: string
          source_module?: string
          tax_inclusive?: boolean
          tax_rate?: number
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Update: {
          auto_daily?: boolean
          billing_unit?: string
          category?: string
          code?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          default_rate?: number
          description?: string | null
          effective_from?: string
          effective_to?: string | null
          hospital_id?: string
          id?: string
          inventory_item_id?: string | null
          is_active?: boolean
          item_type?: string
          name?: string
          source_module?: string
          tax_inclusive?: boolean
          tax_rate?: number
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Relationships: []
      }
      billing_master_rate_history: {
        Row: {
          changed_by: string | null
          changed_by_name: string | null
          created_at: string
          effective_from: string
          hospital_id: string
          id: string
          master_id: string
          new_rate: number
          new_tax_rate: number | null
          old_rate: number | null
          old_tax_rate: number | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          changed_by_name?: string | null
          created_at?: string
          effective_from?: string
          hospital_id: string
          id?: string
          master_id: string
          new_rate: number
          new_tax_rate?: number | null
          old_rate?: number | null
          old_tax_rate?: number | null
          reason?: string | null
        }
        Update: {
          changed_by?: string | null
          changed_by_name?: string | null
          created_at?: string
          effective_from?: string
          hospital_id?: string
          id?: string
          master_id?: string
          new_rate?: number
          new_tax_rate?: number | null
          old_rate?: number | null
          old_tax_rate?: number | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_master_rate_history_master_id_fkey"
            columns: ["master_id"]
            isOneToOne: false
            referencedRelation: "billing_master"
            referencedColumns: ["id"]
          },
        ]
      }
      chronic_conditions: {
        Row: {
          category: string | null
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          category?: string | null
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      composite_test_items: {
        Row: {
          child_test_id: string
          created_at: string
          hospital_id: string
          id: string
          parent_test_id: string
        }
        ComputedFields: never
        Insert: {
          child_test_id: string
          created_at?: string
          hospital_id: string
          id?: string
          parent_test_id: string
        }
        Update: {
          child_test_id?: string
          created_at?: string
          hospital_id?: string
          id?: string
          parent_test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "composite_test_items_child_test_id_fkey"
            columns: ["child_test_id"]
            isOneToOne: false
            referencedRelation: "lab_test_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "composite_test_items_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "composite_test_items_parent_test_id_fkey"
            columns: ["parent_test_id"]
            isOneToOne: false
            referencedRelation: "lab_test_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_bill_items: {
        Row: {
          bill_id: string
          category: string | null
          description: string
          hospital_id: string
          id: string
          qty: number | null
          total: number | null
          unit_price: number | null
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          category?: string | null
          description: string
          hospital_id: string
          id?: string
          qty?: number | null
          total?: number | null
          unit_price?: number | null
        }
        Update: {
          bill_id?: string
          category?: string | null
          description?: string
          hospital_id?: string
          id?: string
          qty?: number | null
          total?: number | null
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "daycare_bill_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "daycare_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_bill_items_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_bills: {
        Row: {
          amount_paid: number
          bill_seq: number
          collected_at: string | null
          collected_by: string | null
          collected_by_name: string | null
          created_at: string
          discount: number | null
          grand_total: number | null
          hospital_id: string
          id: string
          is_supplementary: boolean
          payment_mode: string | null
          payment_status: string | null
          payments: NonNullable<Json>
          session_id: string
          subtotal: number | null
          tax: number | null
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          bill_seq?: number
          collected_at?: string | null
          collected_by?: string | null
          collected_by_name?: string | null
          created_at?: string
          discount?: number | null
          grand_total?: number | null
          hospital_id: string
          id?: string
          is_supplementary?: boolean
          payment_mode?: string | null
          payment_status?: string | null
          payments?: NonNullable<Json>
          session_id: string
          subtotal?: number | null
          tax?: number | null
        }
        Update: {
          amount_paid?: number
          bill_seq?: number
          collected_at?: string | null
          collected_by?: string | null
          collected_by_name?: string | null
          created_at?: string
          discount?: number | null
          grand_total?: number | null
          hospital_id?: string
          id?: string
          is_supplementary?: boolean
          payment_mode?: string | null
          payment_status?: string | null
          payments?: NonNullable<Json>
          session_id?: string
          subtotal?: number | null
          tax?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "daycare_bills_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_bills_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "daycare_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_case_items: {
        Row: {
          administered_at: string | null
          administered_by: string | null
          administered_by_name: string | null
          bill_id: string | null
          created_at: string
          doctor_name: string | null
          dosage: string | null
          duration: string | null
          frequency: string | null
          hospital_id: string
          id: string
          inventory_item_id: string | null
          issued_qty: number
          item_type: string
          lab_order_id: string | null
          medicine_id: string | null
          name: string
          notes: string | null
          qty: number
          ref_id: string | null
          returned_qty: number
          session_id: string
          status: string
          total: number
          unit_price: number
          updated_at: string
          wasted_qty: number
        }
        ComputedFields: never
        Insert: {
          administered_at?: string | null
          administered_by?: string | null
          administered_by_name?: string | null
          bill_id?: string | null
          created_at?: string
          doctor_name?: string | null
          dosage?: string | null
          duration?: string | null
          frequency?: string | null
          hospital_id: string
          id?: string
          inventory_item_id?: string | null
          issued_qty?: number
          item_type: string
          lab_order_id?: string | null
          medicine_id?: string | null
          name: string
          notes?: string | null
          qty?: number
          ref_id?: string | null
          returned_qty?: number
          session_id: string
          status?: string
          total?: number
          unit_price?: number
          updated_at?: string
          wasted_qty?: number
        }
        Update: {
          administered_at?: string | null
          administered_by?: string | null
          administered_by_name?: string | null
          bill_id?: string | null
          created_at?: string
          doctor_name?: string | null
          dosage?: string | null
          duration?: string | null
          frequency?: string | null
          hospital_id?: string
          id?: string
          inventory_item_id?: string | null
          issued_qty?: number
          item_type?: string
          lab_order_id?: string | null
          medicine_id?: string | null
          name?: string
          notes?: string | null
          qty?: number
          ref_id?: string | null
          returned_qty?: number
          session_id?: string
          status?: string
          total?: number
          unit_price?: number
          updated_at?: string
          wasted_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "daycare_case_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "daycare_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_case_items_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_case_items_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_case_items_lab_order_id_fkey"
            columns: ["lab_order_id"]
            isOneToOne: false
            referencedRelation: "lab_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_case_items_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "daycare_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_medicine_txns: {
        Row: {
          amount: number
          case_item_id: string | null
          created_at: string
          hospital_id: string
          id: string
          medicine_id: string | null
          medicine_name: string
          qty: number
          reason: string
          reference: string
          session_id: string
          staff_id: string | null
          staff_name: string
          txn_type: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          amount?: number
          case_item_id?: string | null
          created_at?: string
          hospital_id: string
          id?: string
          medicine_id?: string | null
          medicine_name: string
          qty: number
          reason?: string
          reference?: string
          session_id: string
          staff_id?: string | null
          staff_name?: string
          txn_type: string
          unit_price?: number
        }
        Update: {
          amount?: number
          case_item_id?: string | null
          created_at?: string
          hospital_id?: string
          id?: string
          medicine_id?: string | null
          medicine_name?: string
          qty?: number
          reason?: string
          reference?: string
          session_id?: string
          staff_id?: string | null
          staff_name?: string
          txn_type?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "daycare_medicine_txns_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_medicine_txns_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "daycare_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_session_treatments: {
        Row: {
          end_time: string | null
          hospital_id: string
          id: string
          notes: string | null
          session_id: string
          start_time: string | null
          status: string
          treatment_id: string | null
          treatment_name: string
        }
        ComputedFields: never
        Insert: {
          end_time?: string | null
          hospital_id: string
          id?: string
          notes?: string | null
          session_id: string
          start_time?: string | null
          status?: string
          treatment_id?: string | null
          treatment_name: string
        }
        Update: {
          end_time?: string | null
          hospital_id?: string
          id?: string
          notes?: string | null
          session_id?: string
          start_time?: string | null
          status?: string
          treatment_id?: string | null
          treatment_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "daycare_session_treatments_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_session_treatments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "daycare_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_session_treatments_treatment_id_fkey"
            columns: ["treatment_id"]
            isOneToOne: false
            referencedRelation: "daycare_treatments"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_sessions: {
        Row: {
          admission_time: string | null
          age: number | null
          appointment_id: string | null
          chief_complaint: string | null
          created_at: string
          department: string | null
          diagnosis: string | null
          discharge_instructions: string | null
          discharge_medicines: string | null
          doctor_advice: string | null
          doctor_charge: number
          doctor_name: string
          final_diagnosis: string | null
          followup_date: string | null
          gender: string | null
          hospital_id: string
          id: string
          mobile: string | null
          notes: string | null
          nursing_charge: number
          patient_id: string | null
          patient_name: string
          registration_number: string
          remarks: string | null
          session_date: string
          status: string
          updated_at: string
          vitals: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          admission_time?: string | null
          age?: number | null
          appointment_id?: string | null
          chief_complaint?: string | null
          created_at?: string
          department?: string | null
          diagnosis?: string | null
          discharge_instructions?: string | null
          discharge_medicines?: string | null
          doctor_advice?: string | null
          doctor_charge?: number
          doctor_name: string
          final_diagnosis?: string | null
          followup_date?: string | null
          gender?: string | null
          hospital_id: string
          id?: string
          mobile?: string | null
          notes?: string | null
          nursing_charge?: number
          patient_id?: string | null
          patient_name: string
          registration_number: string
          remarks?: string | null
          session_date?: string
          status?: string
          updated_at?: string
          vitals?: NonNullable<Json>
        }
        Update: {
          admission_time?: string | null
          age?: number | null
          appointment_id?: string | null
          chief_complaint?: string | null
          created_at?: string
          department?: string | null
          diagnosis?: string | null
          discharge_instructions?: string | null
          discharge_medicines?: string | null
          doctor_advice?: string | null
          doctor_charge?: number
          doctor_name?: string
          final_diagnosis?: string | null
          followup_date?: string | null
          gender?: string | null
          hospital_id?: string
          id?: string
          mobile?: string | null
          notes?: string | null
          nursing_charge?: number
          patient_id?: string | null
          patient_name?: string
          registration_number?: string
          remarks?: string | null
          session_date?: string
          status?: string
          updated_at?: string
          vitals?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "daycare_sessions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_sessions_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_sessions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_timeline: {
        Row: {
          actor: string | null
          created_at: string
          details: string | null
          event: string
          hospital_id: string
          id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          created_at?: string
          details?: string | null
          event: string
          hospital_id: string
          id?: string
          session_id: string
        }
        Update: {
          actor?: string | null
          created_at?: string
          details?: string | null
          event?: string
          hospital_id?: string
          id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daycare_timeline_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_timeline_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "daycare_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_treatment_consumables: {
        Row: {
          charge_separately: boolean
          created_at: string
          hospital_id: string
          id: string
          inventory_item_id: string | null
          item_name: string
          qty: number
          treatment_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          charge_separately?: boolean
          created_at?: string
          hospital_id: string
          id?: string
          inventory_item_id?: string | null
          item_name: string
          qty?: number
          treatment_id: string
          unit_price?: number
        }
        Update: {
          charge_separately?: boolean
          created_at?: string
          hospital_id?: string
          id?: string
          inventory_item_id?: string | null
          item_name?: string
          qty?: number
          treatment_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "daycare_treatment_consumables_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_treatment_consumables_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daycare_treatment_consumables_treatment_id_fkey"
            columns: ["treatment_id"]
            isOneToOne: false
            referencedRelation: "daycare_treatments"
            referencedColumns: ["id"]
          },
        ]
      }
      daycare_treatments: {
        Row: {
          billing_price: number | null
          category: string
          created_at: string
          description: string | null
          duration: string | null
          gst_percent: number
          hospital_id: string
          icon: string | null
          id: string
          is_active: boolean
          name: string
          price: number | null
        }
        ComputedFields: never
        Insert: {
          billing_price?: number | null
          category?: string
          created_at?: string
          description?: string | null
          duration?: string | null
          gst_percent?: number
          hospital_id: string
          icon?: string | null
          id?: string
          is_active?: boolean
          name: string
          price?: number | null
        }
        Update: {
          billing_price?: number | null
          category?: string
          created_at?: string
          description?: string | null
          duration?: string | null
          gst_percent?: number
          hospital_id?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          name?: string
          price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "daycare_treatments_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnosis_master: {
        Row: {
          created_at: string
          created_by: string | null
          hospital_id: string | null
          icd_code: string | null
          icon: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          specialty: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          hospital_id?: string | null
          icd_code?: string | null
          icon?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          specialty: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          hospital_id?: string | null
          icd_code?: string | null
          icon?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          specialty?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnosis_master_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_entries: {
        Row: {
          admission_id: string
          cost: number | null
          created_at: string
          entry_date: string
          hospital_id: string
          id: string
          result: string | null
          test_name: string
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          cost?: number | null
          created_at?: string
          entry_date?: string
          hospital_id: string
          id?: string
          result?: string | null
          test_name: string
        }
        Update: {
          admission_id?: string
          cost?: number | null
          created_at?: string
          entry_date?: string
          hospital_id?: string
          id?: string
          result?: string | null
          test_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_entries_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_entries_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      discharge_summaries: {
        Row: {
          additional_instructions: string | null
          admission_id: string
          approved_at: string | null
          approved_by: string | null
          approved_payload: Json | null
          collection_status: string | null
          condition_at_discharge: string | null
          created_at: string
          discharge_date: string
          discharge_medicines: NonNullable<Json>
          discharged_at: string | null
          discharged_by: string | null
          discharged_by_name: string | null
          due_amount: number | null
          due_approved_by: string | null
          due_reason: string | null
          final_diagnosis: string | null
          follow_up_date: string | null
          follow_up_instructions: string | null
          hospital_id: string
          id: string
          medications_on_discharge: string | null
          paid_amount: number | null
          payment_status: string | null
          status: string
          total_bill: number | null
          treatment_summary: string | null
        }
        ComputedFields: never
        Insert: {
          additional_instructions?: string | null
          admission_id: string
          approved_at?: string | null
          approved_by?: string | null
          approved_payload?: Json | null
          collection_status?: string | null
          condition_at_discharge?: string | null
          created_at?: string
          discharge_date?: string
          discharge_medicines?: NonNullable<Json>
          discharged_at?: string | null
          discharged_by?: string | null
          discharged_by_name?: string | null
          due_amount?: number | null
          due_approved_by?: string | null
          due_reason?: string | null
          final_diagnosis?: string | null
          follow_up_date?: string | null
          follow_up_instructions?: string | null
          hospital_id: string
          id?: string
          medications_on_discharge?: string | null
          paid_amount?: number | null
          payment_status?: string | null
          status?: string
          total_bill?: number | null
          treatment_summary?: string | null
        }
        Update: {
          additional_instructions?: string | null
          admission_id?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_payload?: Json | null
          collection_status?: string | null
          condition_at_discharge?: string | null
          created_at?: string
          discharge_date?: string
          discharge_medicines?: NonNullable<Json>
          discharged_at?: string | null
          discharged_by?: string | null
          discharged_by_name?: string | null
          due_amount?: number | null
          due_approved_by?: string | null
          due_reason?: string | null
          final_diagnosis?: string | null
          follow_up_date?: string | null
          follow_up_instructions?: string | null
          hospital_id?: string
          id?: string
          medications_on_discharge?: string | null
          paid_amount?: number | null
          payment_status?: string | null
          status?: string
          total_bill?: number | null
          treatment_summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "discharge_summaries_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discharge_summaries_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      doctor_schedules: {
        Row: {
          available_from: string | null
          available_to: string | null
          consultation_duration: number | null
          created_at: string
          doctor_name: string
          hospital_id: string
          id: string
          schedule_date: string
          specialization: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          available_from?: string | null
          available_to?: string | null
          consultation_duration?: number | null
          created_at?: string
          doctor_name: string
          hospital_id: string
          id?: string
          schedule_date?: string
          specialization?: string | null
          updated_at?: string
        }
        Update: {
          available_from?: string | null
          available_to?: string | null
          consultation_duration?: number | null
          created_at?: string
          doctor_name?: string
          hospital_id?: string
          id?: string
          schedule_date?: string
          specialization?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "doctor_schedules_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      doctor_visit_notes: {
        Row: {
          admission_id: string
          correction_reason: string | null
          created_at: string
          doctor: string
          hospital_id: string
          id: string
          instructions: string | null
          notes: string | null
          parent_note_id: string | null
          signed_at: string | null
          signed_by: string | null
          visit_date: string
          visit_time: string | null
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          correction_reason?: string | null
          created_at?: string
          doctor: string
          hospital_id: string
          id?: string
          instructions?: string | null
          notes?: string | null
          parent_note_id?: string | null
          signed_at?: string | null
          signed_by?: string | null
          visit_date?: string
          visit_time?: string | null
        }
        Update: {
          admission_id?: string
          correction_reason?: string | null
          created_at?: string
          doctor?: string
          hospital_id?: string
          id?: string
          instructions?: string | null
          notes?: string | null
          parent_note_id?: string | null
          signed_at?: string | null
          signed_by?: string | null
          visit_date?: string
          visit_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "doctor_visit_notes_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctor_visit_notes_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctor_visit_notes_parent_note_id_fkey"
            columns: ["parent_note_id"]
            isOneToOne: false
            referencedRelation: "doctor_visit_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      external_practitioners: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string | null
          full_name: string
          hospital_id: string
          id: string
          is_active: boolean
          mobile: string | null
          notes: string | null
          organization: string | null
          qualification: string | null
          registration_no: string | null
          role_tag: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          full_name: string
          hospital_id: string
          id?: string
          is_active?: boolean
          mobile?: string | null
          notes?: string | null
          organization?: string | null
          qualification?: string | null
          registration_no?: string | null
          role_tag?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          full_name?: string
          hospital_id?: string
          id?: string
          is_active?: boolean
          mobile?: string | null
          notes?: string | null
          organization?: string | null
          qualification?: string | null
          registration_no?: string | null
          role_tag?: string
          updated_at?: string
        }
        Relationships: []
      }
      followup_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          created_at: string
          details: NonNullable<Json>
          entity_id: string | null
          entity_type: string | null
          hospital_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string | null
          hospital_id: string
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string | null
          hospital_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "followup_audit_log_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      followup_doctor_policies: {
        Row: {
          created_at: string
          department: string | null
          doctor_name: string
          enabled: boolean
          hospital_id: string
          id: string
          max_visits: number | null
          remarks: string | null
          updated_at: string
          window_days: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department?: string | null
          doctor_name: string
          enabled?: boolean
          hospital_id: string
          id?: string
          max_visits?: number | null
          remarks?: string | null
          updated_at?: string
          window_days?: number | null
        }
        Update: {
          created_at?: string
          department?: string | null
          doctor_name?: string
          enabled?: boolean
          hospital_id?: string
          id?: string
          max_visits?: number | null
          remarks?: string | null
          updated_at?: string
          window_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "followup_doctor_policies_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      followup_entitlements: {
        Row: {
          consent: boolean
          created_at: string
          department: string | null
          doctor_name: string
          expiry_date: string
          hospital_id: string
          id: string
          max_visits: number
          mobile: string
          patient_id: string | null
          patient_name: string
          registration_number: string
          source_appointment_id: string | null
          source_visit_date: string
          status: string
          updated_at: string
          used_visits: number
        }
        ComputedFields: never
        Insert: {
          consent?: boolean
          created_at?: string
          department?: string | null
          doctor_name: string
          expiry_date: string
          hospital_id: string
          id?: string
          max_visits?: number
          mobile?: string
          patient_id?: string | null
          patient_name?: string
          registration_number?: string
          source_appointment_id?: string | null
          source_visit_date: string
          status?: string
          updated_at?: string
          used_visits?: number
        }
        Update: {
          consent?: boolean
          created_at?: string
          department?: string | null
          doctor_name?: string
          expiry_date?: string
          hospital_id?: string
          id?: string
          max_visits?: number
          mobile?: string
          patient_id?: string | null
          patient_name?: string
          registration_number?: string
          source_appointment_id?: string | null
          source_visit_date?: string
          status?: string
          updated_at?: string
          used_visits?: number
        }
        Relationships: [
          {
            foreignKeyName: "followup_entitlements_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      followup_policies: {
        Row: {
          created_at: string
          department_wise: boolean
          doctor_wise: boolean
          enabled: boolean
          hospital_id: string
          id: string
          max_visits: number
          notes: string | null
          push_enabled: boolean
          reminder_days: number[]
          reminder_enabled: boolean
          sms_enabled: boolean
          updated_at: string
          updated_by: string | null
          whatsapp_enabled: boolean
          window_days: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department_wise?: boolean
          doctor_wise?: boolean
          enabled?: boolean
          hospital_id: string
          id?: string
          max_visits?: number
          notes?: string | null
          push_enabled?: boolean
          reminder_days?: number[]
          reminder_enabled?: boolean
          sms_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          whatsapp_enabled?: boolean
          window_days?: number
        }
        Update: {
          created_at?: string
          department_wise?: boolean
          doctor_wise?: boolean
          enabled?: boolean
          hospital_id?: string
          id?: string
          max_visits?: number
          notes?: string | null
          push_enabled?: boolean
          reminder_days?: number[]
          reminder_enabled?: boolean
          sms_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          whatsapp_enabled?: boolean
          window_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "followup_policies_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: true
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      followup_reminders: {
        Row: {
          channel: string
          created_at: string
          delivered_at: string | null
          entitlement_id: string
          error_message: string | null
          hospital_id: string
          id: string
          message: string | null
          offset_days: number
          provider_ref: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          delivered_at?: string | null
          entitlement_id: string
          error_message?: string | null
          hospital_id: string
          id?: string
          message?: string | null
          offset_days?: number
          provider_ref?: string | null
          scheduled_for: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          channel?: string
          created_at?: string
          delivered_at?: string | null
          entitlement_id?: string
          error_message?: string | null
          hospital_id?: string
          id?: string
          message?: string | null
          offset_days?: number
          provider_ref?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "followup_reminders_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "followup_entitlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "followup_reminders_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      followup_visits: {
        Row: {
          appointment_id: string | null
          booked_by: string | null
          channel: string
          created_at: string
          doctor_name: string
          entitlement_id: string
          hospital_id: string
          id: string
          source_appointment_id: string | null
          status: string
          token_no: number | null
          updated_at: string
          visit_date: string
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          booked_by?: string | null
          channel?: string
          created_at?: string
          doctor_name: string
          entitlement_id: string
          hospital_id: string
          id?: string
          source_appointment_id?: string | null
          status?: string
          token_no?: number | null
          updated_at?: string
          visit_date: string
        }
        Update: {
          appointment_id?: string | null
          booked_by?: string | null
          channel?: string
          created_at?: string
          doctor_name?: string
          entitlement_id?: string
          hospital_id?: string
          id?: string
          source_appointment_id?: string | null
          status?: string
          token_no?: number | null
          updated_at?: string
          visit_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "followup_visits_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "followup_entitlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "followup_visits_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_lab_test_overrides: {
        Row: {
          created_at: string
          hospital_id: string
          id: string
          is_favorite: boolean
          is_hidden: boolean
          master_test_id: string
          price: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hospital_id: string
          id?: string
          is_favorite?: boolean
          is_hidden?: boolean
          master_test_id: string
          price?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          hospital_id?: string
          id?: string
          is_favorite?: boolean
          is_hidden?: boolean
          master_test_id?: string
          price?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hospital_lab_test_overrides_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hospital_lab_test_overrides_master_test_id_fkey"
            columns: ["master_test_id"]
            isOneToOne: false
            referencedRelation: "lab_test_master"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_profiles: {
        Row: {
          basic: NonNullable<Json>
          branding: NonNullable<Json>
          compliance: NonNullable<Json>
          contact: NonNullable<Json>
          created_at: string
          departments: NonNullable<Json>
          doctors: NonNullable<Json>
          documents: NonNullable<Json>
          facilities: NonNullable<Json>
          gallery: NonNullable<Json>
          hospital_id: string
          id: string
          last_published_at: string | null
          patient_app: NonNullable<Json>
          published: boolean
          published_snapshot: Json | null
          published_version: number
          signatures: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          basic?: NonNullable<Json>
          branding?: NonNullable<Json>
          compliance?: NonNullable<Json>
          contact?: NonNullable<Json>
          created_at?: string
          departments?: NonNullable<Json>
          doctors?: NonNullable<Json>
          documents?: NonNullable<Json>
          facilities?: NonNullable<Json>
          gallery?: NonNullable<Json>
          hospital_id: string
          id?: string
          last_published_at?: string | null
          patient_app?: NonNullable<Json>
          published?: boolean
          published_snapshot?: Json | null
          published_version?: number
          signatures?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          basic?: NonNullable<Json>
          branding?: NonNullable<Json>
          compliance?: NonNullable<Json>
          contact?: NonNullable<Json>
          created_at?: string
          departments?: NonNullable<Json>
          doctors?: NonNullable<Json>
          documents?: NonNullable<Json>
          facilities?: NonNullable<Json>
          gallery?: NonNullable<Json>
          hospital_id?: string
          id?: string
          last_published_at?: string | null
          patient_app?: NonNullable<Json>
          published?: boolean
          published_snapshot?: Json | null
          published_version?: number
          signatures?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hospital_profiles_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: true
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_setup_audit: {
        Row: {
          action: string
          actor_id: string
          after_value: Json | null
          before_value: Json | null
          created_at: string
          hospital_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          after_value?: Json | null
          before_value?: Json | null
          created_at?: string
          hospital_id: string
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string
          after_value?: Json | null
          before_value?: Json | null
          created_at?: string
          hospital_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hospital_setup_audit_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospital_subscriptions: {
        Row: {
          amount: number
          billing_cycle: string
          cancelled_at: string | null
          created_at: string
          currency: string
          current_period_end: string | null
          features: NonNullable<Json>
          hospital_id: string
          id: string
          max_patients_per_month: number | null
          max_users: number | null
          notes: string | null
          plan: Database["public"]["Enums"]["subscription_plan"]
          started_at: string
          status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          billing_cycle?: string
          cancelled_at?: string | null
          created_at?: string
          currency?: string
          current_period_end?: string | null
          features?: NonNullable<Json>
          hospital_id: string
          id?: string
          max_patients_per_month?: number | null
          max_users?: number | null
          notes?: string | null
          plan?: Database["public"]["Enums"]["subscription_plan"]
          started_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          billing_cycle?: string
          cancelled_at?: string | null
          created_at?: string
          currency?: string
          current_period_end?: string | null
          features?: NonNullable<Json>
          hospital_id?: string
          id?: string
          max_patients_per_month?: number | null
          max_users?: number | null
          notes?: string | null
          plan?: Database["public"]["Enums"]["subscription_plan"]
          started_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hospital_subscriptions_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: true
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      hospitals: {
        Row: {
          address: string | null
          ai_enabled: boolean
          city: string | null
          country: string | null
          created_at: string
          currency: string | null
          email: string | null
          followup_enabled: boolean
          gstin: string | null
          id: string
          is_active: boolean
          license_number: string | null
          logo_url: string | null
          name: string
          phone: string | null
          pincode: string | null
          registration_prefix: string | null
          state: string | null
          tagline: string | null
          timezone: string | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          ai_enabled?: boolean
          city?: string | null
          country?: string | null
          created_at?: string
          currency?: string | null
          email?: string | null
          followup_enabled?: boolean
          gstin?: string | null
          id?: string
          is_active?: boolean
          license_number?: string | null
          logo_url?: string | null
          name: string
          phone?: string | null
          pincode?: string | null
          registration_prefix?: string | null
          state?: string | null
          tagline?: string | null
          timezone?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string | null
          ai_enabled?: boolean
          city?: string | null
          country?: string | null
          created_at?: string
          currency?: string | null
          email?: string | null
          followup_enabled?: boolean
          gstin?: string | null
          id?: string
          is_active?: boolean
          license_number?: string | null
          logo_url?: string | null
          name?: string
          phone?: string | null
          pincode?: string | null
          registration_prefix?: string | null
          state?: string | null
          tagline?: string | null
          timezone?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          barcode: string | null
          batch_no: string | null
          category: string
          consumption_rate: number | null
          created_at: string
          department: string | null
          expiry_date: string | null
          gst_percent: number | null
          hospital_id: string
          hsn_code: string | null
          id: string
          item_class: string
          manufacturer: string | null
          min_stock: number | null
          name: string
          purchase_date: string | null
          selling_price: number | null
          sku: string | null
          stock: number
          unit: string | null
          unit_price: number | null
          updated_at: string
          vendor: string | null
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          batch_no?: string | null
          category?: string
          consumption_rate?: number | null
          created_at?: string
          department?: string | null
          expiry_date?: string | null
          gst_percent?: number | null
          hospital_id: string
          hsn_code?: string | null
          id?: string
          item_class?: string
          manufacturer?: string | null
          min_stock?: number | null
          name: string
          purchase_date?: string | null
          selling_price?: number | null
          sku?: string | null
          stock?: number
          unit?: string | null
          unit_price?: number | null
          updated_at?: string
          vendor?: string | null
        }
        Update: {
          barcode?: string | null
          batch_no?: string | null
          category?: string
          consumption_rate?: number | null
          created_at?: string
          department?: string | null
          expiry_date?: string | null
          gst_percent?: number | null
          hospital_id?: string
          hsn_code?: string | null
          id?: string
          item_class?: string
          manufacturer?: string | null
          min_stock?: number | null
          name?: string
          purchase_date?: string | null
          selling_price?: number | null
          sku?: string | null
          stock?: number
          unit?: string | null
          unit_price?: number | null
          updated_at?: string
          vendor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_admission_audit: {
        Row: {
          action: string
          actor_id: string | null
          admission_id: string
          created_at: string
          details: NonNullable<Json>
          hospital_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          admission_id: string
          created_at?: string
          details?: NonNullable<Json>
          hospital_id: string
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          admission_id?: string
          created_at?: string
          details?: NonNullable<Json>
          hospital_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ipd_admission_audit_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_admission_audit_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_admissions: {
        Row: {
          admission_date: string
          admission_number: string | null
          admission_request_id: string | null
          admission_type: string | null
          admitting_doctor: string
          age: number | null
          appointment_id: string | null
          bed_id: string | null
          bed_number: string | null
          blood_group: string | null
          contact_number: string | null
          created_at: string
          department: string | null
          diagnosis: string | null
          discharge_date: string | null
          emergency_contact: string | null
          gender: string | null
          hospital_id: string
          id: string
          insurance_info: string | null
          patient_id: string | null
          patient_name: string
          referred_by: string | null
          registration_number: string
          status: string
          updated_at: string
          ward_id: string | null
          ward_name: string | null
        }
        ComputedFields: never
        Insert: {
          admission_date?: string
          admission_number?: string | null
          admission_request_id?: string | null
          admission_type?: string | null
          admitting_doctor: string
          age?: number | null
          appointment_id?: string | null
          bed_id?: string | null
          bed_number?: string | null
          blood_group?: string | null
          contact_number?: string | null
          created_at?: string
          department?: string | null
          diagnosis?: string | null
          discharge_date?: string | null
          emergency_contact?: string | null
          gender?: string | null
          hospital_id: string
          id?: string
          insurance_info?: string | null
          patient_id?: string | null
          patient_name: string
          referred_by?: string | null
          registration_number: string
          status?: string
          updated_at?: string
          ward_id?: string | null
          ward_name?: string | null
        }
        Update: {
          admission_date?: string
          admission_number?: string | null
          admission_request_id?: string | null
          admission_type?: string | null
          admitting_doctor?: string
          age?: number | null
          appointment_id?: string | null
          bed_id?: string | null
          bed_number?: string | null
          blood_group?: string | null
          contact_number?: string | null
          created_at?: string
          department?: string | null
          diagnosis?: string | null
          discharge_date?: string | null
          emergency_contact?: string | null
          gender?: string | null
          hospital_id?: string
          id?: string
          insurance_info?: string | null
          patient_id?: string | null
          patient_name?: string
          referred_by?: string | null
          registration_number?: string
          status?: string
          updated_at?: string
          ward_id?: string | null
          ward_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ipd_admissions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_admissions_bed_id_fkey"
            columns: ["bed_id"]
            isOneToOne: false
            referencedRelation: "beds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_admissions_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_admissions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_admissions_ward_id_fkey"
            columns: ["ward_id"]
            isOneToOne: false
            referencedRelation: "wards"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_bill_audit: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          bill_id: string
          created_at: string
          details: NonNullable<Json>
          hospital_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          bill_id: string
          created_at?: string
          details?: NonNullable<Json>
          hospital_id: string
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          bill_id?: string
          created_at?: string
          details?: NonNullable<Json>
          hospital_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ipd_bill_audit_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "ipd_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_bill_items: {
        Row: {
          admission_id: string
          bill_id: string
          billing_master_id: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_by_name: string | null
          category: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          description: string
          discount: number
          hospital_id: string
          id: string
          is_custom: boolean
          item_code: string | null
          note: string | null
          occurred_at: string
          patient_id: string | null
          quantity: number
          source_module: string
          source_ref_id: string | null
          source_ref_table: string | null
          tax_amount: number
          tax_rate: number
          total: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          bill_id: string
          billing_master_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_name?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description: string
          discount?: number
          hospital_id: string
          id?: string
          is_custom?: boolean
          item_code?: string | null
          note?: string | null
          occurred_at?: string
          patient_id?: string | null
          quantity?: number
          source_module?: string
          source_ref_id?: string | null
          source_ref_table?: string | null
          tax_amount?: number
          tax_rate?: number
          total?: number
          unit_price?: number
        }
        Update: {
          admission_id?: string
          bill_id?: string
          billing_master_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_name?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string
          discount?: number
          hospital_id?: string
          id?: string
          is_custom?: boolean
          item_code?: string | null
          note?: string | null
          occurred_at?: string
          patient_id?: string | null
          quantity?: number
          source_module?: string
          source_ref_id?: string | null
          source_ref_table?: string | null
          tax_amount?: number
          tax_rate?: number
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "ipd_bill_items_admission_fk"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_bill_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "ipd_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_bill_items_billing_master_id_fkey"
            columns: ["billing_master_id"]
            isOneToOne: false
            referencedRelation: "billing_master"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_bill_items_patient_fk"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_bill_payments: {
        Row: {
          allocation_category: string | null
          amount: number
          bill_id: string
          created_at: string
          hospital_id: string
          id: string
          idempotency_key: string | null
          kind: string
          notes: string | null
          paid_at: string
          payment_mode: string
          received_by: string | null
          received_by_name: string | null
          reference_no: string | null
          request_payload: Json | null
          source_module: string | null
          source_ref_id: string | null
          source_ref_table: string | null
          split_index: number | null
        }
        ComputedFields: never
        Insert: {
          allocation_category?: string | null
          amount: number
          bill_id: string
          created_at?: string
          hospital_id: string
          id?: string
          idempotency_key?: string | null
          kind?: string
          notes?: string | null
          paid_at?: string
          payment_mode: string
          received_by?: string | null
          received_by_name?: string | null
          reference_no?: string | null
          request_payload?: Json | null
          source_module?: string | null
          source_ref_id?: string | null
          source_ref_table?: string | null
          split_index?: number | null
        }
        Update: {
          allocation_category?: string | null
          amount?: number
          bill_id?: string
          created_at?: string
          hospital_id?: string
          id?: string
          idempotency_key?: string | null
          kind?: string
          notes?: string | null
          paid_at?: string
          payment_mode?: string
          received_by?: string | null
          received_by_name?: string | null
          reference_no?: string | null
          request_payload?: Json | null
          source_module?: string | null
          source_ref_id?: string | null
          source_ref_table?: string | null
          split_index?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ipd_bill_payments_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "ipd_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_bills: {
        Row: {
          admission_id: string
          advance_total: number
          balance_due: number
          bill_no: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          discount_amount: number
          discount_approved_by: string | null
          discount_at: string | null
          discount_by: string | null
          discount_by_name: string | null
          discount_reason: string | null
          discount_type: string | null
          discount_value: number
          finalized_at: string | null
          finalized_by: string | null
          finalized_by_name: string | null
          gross_total: number
          hospital_id: string
          id: string
          last_synced_at: string | null
          net_total: number
          notes: string | null
          paid_total: number
          refund_due: number
          status: string
          tax_amount: number
          tax_rate: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          advance_total?: number
          balance_due?: number
          bill_no?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          discount_amount?: number
          discount_approved_by?: string | null
          discount_at?: string | null
          discount_by?: string | null
          discount_by_name?: string | null
          discount_reason?: string | null
          discount_type?: string | null
          discount_value?: number
          finalized_at?: string | null
          finalized_by?: string | null
          finalized_by_name?: string | null
          gross_total?: number
          hospital_id: string
          id?: string
          last_synced_at?: string | null
          net_total?: number
          notes?: string | null
          paid_total?: number
          refund_due?: number
          status?: string
          tax_amount?: number
          tax_rate?: number
          updated_at?: string
        }
        Update: {
          admission_id?: string
          advance_total?: number
          balance_due?: number
          bill_no?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          discount_amount?: number
          discount_approved_by?: string | null
          discount_at?: string | null
          discount_by?: string | null
          discount_by_name?: string | null
          discount_reason?: string | null
          discount_type?: string | null
          discount_value?: number
          finalized_at?: string | null
          finalized_by?: string | null
          finalized_by_name?: string | null
          gross_total?: number
          hospital_id?: string
          id?: string
          last_synced_at?: string | null
          net_total?: number
          notes?: string | null
          paid_total?: number
          refund_due?: number
          status?: string
          tax_amount?: number
          tax_rate?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ipd_bills_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: true
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_medication_administrations: {
        Row: {
          admission_id: string
          hospital_id: string
          id: string
          order_item_id: string
          patient_id: string
          reason: string | null
          recorded_at: string
          recorded_by: string
          request_id: string
          scheduled_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          hospital_id: string
          id?: string
          order_item_id: string
          patient_id: string
          reason?: string | null
          recorded_at?: string
          recorded_by: string
          request_id: string
          scheduled_at: string
          status: string
        }
        Update: {
          admission_id?: string
          hospital_id?: string
          id?: string
          order_item_id?: string
          patient_id?: string
          reason?: string | null
          recorded_at?: string
          recorded_by?: string
          request_id?: string
          scheduled_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "ipd_medication_administrations_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_medication_administrations_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_medication_administrations_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "prescription_order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_medication_administrations_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_observations: {
        Row: {
          admission_id: string
          blood_glucose: number | null
          bp: string | null
          height: number | null
          hospital_id: string
          id: string
          notes: string | null
          patient_id: string
          pulse: number | null
          recorded_at: string
          recorded_by: string
          request_id: string
          respiratory_rate: number | null
          spo2: number | null
          temperature: number | null
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          blood_glucose?: number | null
          bp?: string | null
          height?: number | null
          hospital_id: string
          id?: string
          notes?: string | null
          patient_id: string
          pulse?: number | null
          recorded_at?: string
          recorded_by: string
          request_id: string
          respiratory_rate?: number | null
          spo2?: number | null
          temperature?: number | null
          weight?: number | null
        }
        Update: {
          admission_id?: string
          blood_glucose?: number | null
          bp?: string | null
          height?: number | null
          hospital_id?: string
          id?: string
          notes?: string | null
          patient_id?: string
          pulse?: number | null
          recorded_at?: string
          recorded_by?: string
          request_id?: string
          respiratory_rate?: number | null
          spo2?: number | null
          temperature?: number | null
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ipd_observations_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_observations_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_observations_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_operation_counters: {
        Row: {
          counter_key: string
          hospital_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          counter_key: string
          hospital_id: string
          value?: number
        }
        Update: {
          counter_key?: string
          hospital_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "ipd_operation_counters_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_reconciliation_reviews: {
        Row: {
          admission_id: string
          decision: string
          hospital_id: string
          id: string
          reason: string
          reviewed_at: string
          reviewed_by: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          decision: string
          hospital_id: string
          id?: string
          reason: string
          reviewed_at?: string
          reviewed_by: string
          snapshot: NonNullable<Json>
        }
        Update: {
          admission_id?: string
          decision?: string
          hospital_id?: string
          id?: string
          reason?: string
          reviewed_at?: string
          reviewed_by?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "ipd_reconciliation_reviews_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_reconciliation_reviews_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      ipd_record_corrections: {
        Row: {
          admission_id: string
          created_at: string
          created_by: string
          hospital_id: string
          id: string
          original_record: NonNullable<Json>
          proposed_correction: NonNullable<Json>
          reason: string
          record_id: string
          record_type: string
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          created_at?: string
          created_by: string
          hospital_id: string
          id?: string
          original_record: NonNullable<Json>
          proposed_correction: NonNullable<Json>
          reason: string
          record_id: string
          record_type: string
        }
        Update: {
          admission_id?: string
          created_at?: string
          created_by?: string
          hospital_id?: string
          id?: string
          original_record?: NonNullable<Json>
          proposed_correction?: NonNullable<Json>
          reason?: string
          record_id?: string
          record_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "ipd_record_corrections_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ipd_record_corrections_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_id_counters: {
        Row: {
          counter: number
          hospital_id: string
          kind: string
          year: number
        }
        ComputedFields: never
        Insert: {
          counter?: number
          hospital_id: string
          kind: string
          year: number
        }
        Update: {
          counter?: number
          hospital_id?: string
          kind?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "lab_id_counters_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_orders: {
        Row: {
          appointment_id: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          category: string
          clinical_notes: string | null
          collected_by: string
          completed_at: string | null
          created_at: string
          daycare_session_id: string | null
          hospital_id: string
          id: string
          ipd_admission_id: string | null
          order_source: string
          ordered_at: string
          ordered_by: string
          parameter_count: number
          patient_address: string | null
          patient_age: number | null
          patient_gender: string | null
          patient_mobile: string | null
          patient_name: string
          patient_reg_no: string
          patient_source: string
          payment_mode: string | null
          payment_status: string | null
          price: number
          priority: string
          refund_status: string | null
          report_file_name: string | null
          report_file_url: string | null
          report_id: string | null
          report_notes: string | null
          sample_collected_at: string | null
          sample_id: string | null
          sample_type: string
          status: string
          test_name: string
          test_type: string
          ward_bed: string | null
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          category?: string
          clinical_notes?: string | null
          collected_by?: string
          completed_at?: string | null
          created_at?: string
          daycare_session_id?: string | null
          hospital_id: string
          id?: string
          ipd_admission_id?: string | null
          order_source?: string
          ordered_at?: string
          ordered_by: string
          parameter_count?: number
          patient_address?: string | null
          patient_age?: number | null
          patient_gender?: string | null
          patient_mobile?: string | null
          patient_name: string
          patient_reg_no: string
          patient_source?: string
          payment_mode?: string | null
          payment_status?: string | null
          price?: number
          priority?: string
          refund_status?: string | null
          report_file_name?: string | null
          report_file_url?: string | null
          report_id?: string | null
          report_notes?: string | null
          sample_collected_at?: string | null
          sample_id?: string | null
          sample_type?: string
          status?: string
          test_name: string
          test_type?: string
          ward_bed?: string | null
        }
        Update: {
          appointment_id?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          category?: string
          clinical_notes?: string | null
          collected_by?: string
          completed_at?: string | null
          created_at?: string
          daycare_session_id?: string | null
          hospital_id?: string
          id?: string
          ipd_admission_id?: string | null
          order_source?: string
          ordered_at?: string
          ordered_by?: string
          parameter_count?: number
          patient_address?: string | null
          patient_age?: number | null
          patient_gender?: string | null
          patient_mobile?: string | null
          patient_name?: string
          patient_reg_no?: string
          patient_source?: string
          payment_mode?: string | null
          payment_status?: string | null
          price?: number
          priority?: string
          refund_status?: string | null
          report_file_name?: string | null
          report_file_url?: string | null
          report_id?: string | null
          report_notes?: string | null
          sample_collected_at?: string | null
          sample_id?: string | null
          sample_type?: string
          status?: string
          test_name?: string
          test_type?: string
          ward_bed?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lab_orders_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_orders_daycare_session_id_fkey"
            columns: ["daycare_session_id"]
            isOneToOne: false
            referencedRelation: "daycare_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_orders_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_orders_ipd_admission_id_fkey"
            columns: ["ipd_admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_results: {
        Row: {
          hospital_id: string
          id: string
          is_abnormal: boolean | null
          lab_order_id: string
          normal_range: string | null
          parameter: string
          unit: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          hospital_id: string
          id?: string
          is_abnormal?: boolean | null
          lab_order_id: string
          normal_range?: string | null
          parameter: string
          unit?: string | null
          value?: string | null
        }
        Update: {
          hospital_id?: string
          id?: string
          is_abnormal?: boolean | null
          lab_order_id?: string
          normal_range?: string | null
          parameter?: string
          unit?: string | null
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lab_results_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_results_lab_order_id_fkey"
            columns: ["lab_order_id"]
            isOneToOne: false
            referencedRelation: "lab_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_test_catalog: {
        Row: {
          category: string
          created_at: string
          description: string | null
          hospital_id: string
          id: string
          is_favorite: boolean
          name: string
          price: number
          sample_type: string | null
          tat_hours: number | null
          test_type: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          hospital_id: string
          id?: string
          is_favorite?: boolean
          name: string
          price?: number
          sample_type?: string | null
          tat_hours?: number | null
          test_type?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          hospital_id?: string
          id?: string
          is_favorite?: boolean
          name?: string
          price?: number
          sample_type?: string | null
          tat_hours?: number | null
          test_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "lab_test_catalog_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_test_master: {
        Row: {
          category: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          parameters: NonNullable<Json>
          price: number
          sample_type: string | null
          tat_hours: number | null
          test_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          parameters?: NonNullable<Json>
          price?: number
          sample_type?: string | null
          tat_hours?: number | null
          test_type?: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          parameters?: NonNullable<Json>
          price?: number
          sample_type?: string | null
          tat_hours?: number | null
          test_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      lab_test_parameter_ranges: {
        Row: {
          created_at: string
          hospital_id: string
          id: string
          max_age: string | null
          min_age: number | null
          normal_range: string | null
          parameter_id: string
          sex: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hospital_id: string
          id?: string
          max_age?: string | null
          min_age?: number | null
          normal_range?: string | null
          parameter_id: string
          sex?: string
        }
        Update: {
          created_at?: string
          hospital_id?: string
          id?: string
          max_age?: string | null
          min_age?: number | null
          normal_range?: string | null
          parameter_id?: string
          sex?: string
        }
        Relationships: [
          {
            foreignKeyName: "lab_test_parameter_ranges_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_test_parameter_ranges_parameter_id_fkey"
            columns: ["parameter_id"]
            isOneToOne: false
            referencedRelation: "lab_test_parameters"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_test_parameters: {
        Row: {
          display_order: number
          hospital_id: string
          id: string
          name: string
          result_type: string
          test_id: string
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          display_order?: number
          hospital_id: string
          id?: string
          name: string
          result_type?: string
          test_id: string
          unit?: string | null
        }
        Update: {
          display_order?: number
          hospital_id?: string
          id?: string
          name?: string
          result_type?: string
          test_id?: string
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lab_test_parameters_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_test_parameters_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "lab_test_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          applied_date: string
          approved_by: string | null
          created_at: string
          days: number
          from_date: string
          hospital_id: string
          id: string
          leave_type: string
          reason: string | null
          staff_id: string
          staff_name: string
          status: string | null
          to_date: string
        }
        ComputedFields: never
        Insert: {
          applied_date?: string
          approved_by?: string | null
          created_at?: string
          days?: number
          from_date: string
          hospital_id: string
          id?: string
          leave_type?: string
          reason?: string | null
          staff_id: string
          staff_name: string
          status?: string | null
          to_date: string
        }
        Update: {
          applied_date?: string
          approved_by?: string | null
          created_at?: string
          days?: number
          from_date?: string
          hospital_id?: string
          id?: string
          leave_type?: string
          reason?: string | null
          staff_id?: string
          staff_name?: string
          status?: string | null
          to_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      medicine_entries: {
        Row: {
          admission_id: string
          created_at: string
          dosage: string | null
          entry_date: string
          frequency: string | null
          hospital_id: string
          id: string
          medicine_name: string
          quantity: number | null
          total: number | null
          unit_price: number | null
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          created_at?: string
          dosage?: string | null
          entry_date?: string
          frequency?: string | null
          hospital_id: string
          id?: string
          medicine_name: string
          quantity?: number | null
          total?: number | null
          unit_price?: number | null
        }
        Update: {
          admission_id?: string
          created_at?: string
          dosage?: string | null
          entry_date?: string
          frequency?: string | null
          hospital_id?: string
          id?: string
          medicine_name?: string
          quantity?: number | null
          total?: number | null
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "medicine_entries_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medicine_entries_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      medicine_search_usage: {
        Row: {
          created_at: string
          hospital_id: string
          id: string
          last_used_at: string
          medicine_id: string
          picks: number
          query: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hospital_id: string
          id?: string
          last_used_at?: string
          medicine_id: string
          picks?: number
          query?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          hospital_id?: string
          id?: string
          last_used_at?: string
          medicine_id?: string
          picks?: number
          query?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "medicine_search_usage_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
        ]
      }
      medicines: {
        Row: {
          barcode: string | null
          batch_no: string | null
          brand_name: string | null
          category: string | null
          created_at: string
          dosage_form: string | null
          expiry_date: string | null
          generic_name: string | null
          gst_percent: number | null
          hospital_id: string
          hsn_code: string | null
          id: string
          is_active: boolean | null
          manufacturer: string | null
          min_stock: number | null
          mrp: number
          name: string
          rack_location: string | null
          salt_name: string | null
          selling_price: number | null
          stock: number
          strength: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          batch_no?: string | null
          brand_name?: string | null
          category?: string | null
          created_at?: string
          dosage_form?: string | null
          expiry_date?: string | null
          generic_name?: string | null
          gst_percent?: number | null
          hospital_id: string
          hsn_code?: string | null
          id?: string
          is_active?: boolean | null
          manufacturer?: string | null
          min_stock?: number | null
          mrp?: number
          name: string
          rack_location?: string | null
          salt_name?: string | null
          selling_price?: number | null
          stock?: number
          strength?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          batch_no?: string | null
          brand_name?: string | null
          category?: string | null
          created_at?: string
          dosage_form?: string | null
          expiry_date?: string | null
          generic_name?: string | null
          gst_percent?: number | null
          hospital_id?: string
          hsn_code?: string | null
          id?: string
          is_active?: boolean | null
          manufacturer?: string | null
          min_stock?: number | null
          mrp?: number
          name?: string
          rack_location?: string | null
          salt_name?: string | null
          selling_price?: number | null
          stock?: number
          strength?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "medicines_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_audit: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string
          created_at: string
          id: string
          note: string
          notification_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          id?: string
          note?: string
          notification_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          id?: string
          note?: string
          notification_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_audit_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          notification_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          notification_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          notification_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          dedupe_key: string
          event_type: string
          hospital_id: string
          id: string
          level: string
          message: string
          module: string
          priority: string
          record_id: string | null
          record_type: string | null
          requested_by: string | null
          requested_by_name: string
          resolution_note: string
          resolved_at: string | null
          resolved_by: string | null
          resolved_by_name: string
          route: string | null
          status: string
          target_roles: string[]
          target_user_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key: string
          event_type: string
          hospital_id: string
          id?: string
          level?: string
          message?: string
          module: string
          priority?: string
          record_id?: string | null
          record_type?: string | null
          requested_by?: string | null
          requested_by_name?: string
          resolution_note?: string
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_by_name?: string
          route?: string | null
          status?: string
          target_roles?: string[]
          target_user_id?: string | null
          title: string
        }
        Update: {
          created_at?: string
          dedupe_key?: string
          event_type?: string
          hospital_id?: string
          id?: string
          level?: string
          message?: string
          module?: string
          priority?: string
          record_id?: string | null
          record_type?: string | null
          requested_by?: string | null
          requested_by_name?: string
          resolution_note?: string
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_by_name?: string
          route?: string | null
          status?: string
          target_roles?: string[]
          target_user_id?: string | null
          title?: string
        }
        Relationships: []
      }
      nurse_notes: {
        Row: {
          admission_id: string
          bp: string | null
          care_details: string | null
          care_provided: string[]
          created_at: string
          created_by: string | null
          doctor_instructions: string | null
          doctor_notified: boolean
          hospital_id: string
          id: string
          note_date: string
          note_time: string | null
          notes: string | null
          notification_reason: string | null
          notification_time: string | null
          notified_doctor: string | null
          nurse: string
          oxygen_support: string | null
          pain_score: number | null
          parent_note_id: string | null
          pulse: string | null
          respiratory_rate: string | null
          spo2: string | null
          temp: string | null
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          bp?: string | null
          care_details?: string | null
          care_provided?: string[]
          created_at?: string
          created_by?: string | null
          doctor_instructions?: string | null
          doctor_notified?: boolean
          hospital_id: string
          id?: string
          note_date?: string
          note_time?: string | null
          notes?: string | null
          notification_reason?: string | null
          notification_time?: string | null
          notified_doctor?: string | null
          nurse: string
          oxygen_support?: string | null
          pain_score?: number | null
          parent_note_id?: string | null
          pulse?: string | null
          respiratory_rate?: string | null
          spo2?: string | null
          temp?: string | null
        }
        Update: {
          admission_id?: string
          bp?: string | null
          care_details?: string | null
          care_provided?: string[]
          created_at?: string
          created_by?: string | null
          doctor_instructions?: string | null
          doctor_notified?: boolean
          hospital_id?: string
          id?: string
          note_date?: string
          note_time?: string | null
          notes?: string | null
          notification_reason?: string | null
          notification_time?: string | null
          notified_doctor?: string | null
          nurse?: string
          oxygen_support?: string | null
          pain_score?: number | null
          parent_note_id?: string | null
          pulse?: string | null
          respiratory_rate?: string | null
          spo2?: string | null
          temp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nurse_notes_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nurse_notes_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nurse_notes_parent_note_id_fkey"
            columns: ["parent_note_id"]
            isOneToOne: false
            referencedRelation: "nurse_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      operating_expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          description: string
          expense_date: string
          hospital_id: string
          id: string
          notes: string | null
          payment_mode: string | null
          reference_no: string | null
          updated_at: string
          vendor: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          description: string
          expense_date?: string
          hospital_id: string
          id?: string
          notes?: string | null
          payment_mode?: string | null
          reference_no?: string | null
          updated_at?: string
          vendor?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string
          expense_date?: string
          hospital_id?: string
          id?: string
          notes?: string | null
          payment_mode?: string | null
          reference_no?: string | null
          updated_at?: string
          vendor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operating_expenses_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      patients: {
        Row: {
          address: string | null
          age: number | null
          blood_group: string | null
          chronic_conditions: string | null
          created_at: string
          dob: string | null
          emergency_contact: string | null
          gender: string
          hospital_id: string
          id: string
          mobile: string
          name: string
          registration_number: string
          reminder_consent: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          age?: number | null
          blood_group?: string | null
          chronic_conditions?: string | null
          created_at?: string
          dob?: string | null
          emergency_contact?: string | null
          gender?: string
          hospital_id: string
          id?: string
          mobile: string
          name: string
          registration_number: string
          reminder_consent?: boolean
          updated_at?: string
        }
        Update: {
          address?: string | null
          age?: number | null
          blood_group?: string | null
          chronic_conditions?: string | null
          created_at?: string
          dob?: string | null
          emergency_contact?: string | null
          gender?: string
          hospital_id?: string
          id?: string
          mobile?: string
          name?: string
          registration_number?: string
          reminder_consent?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "patients_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      pharmacy_audit_events: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string
          after_values: Json | null
          before_values: Json | null
          created_at: string
          hospital_id: string
          id: string
          reason: string
          source_id: string
          source_table: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string
          after_values?: Json | null
          before_values?: Json | null
          created_at?: string
          hospital_id: string
          id?: string
          reason: string
          source_id: string
          source_table: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string
          after_values?: Json | null
          before_values?: Json | null
          created_at?: string
          hospital_id?: string
          id?: string
          reason?: string
          source_id?: string
          source_table?: string
        }
        Relationships: []
      }
      pharmacy_operation_requests: {
        Row: {
          actor_id: string
          created_at: string
          hospital_id: string
          id: string
          operation: string
          payload: NonNullable<Json>
          request_id: string
          response: Json | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          hospital_id: string
          id?: string
          operation: string
          payload: NonNullable<Json>
          request_id: string
          response?: Json | null
        }
        Update: {
          actor_id?: string
          created_at?: string
          hospital_id?: string
          id?: string
          operation?: string
          payload?: NonNullable<Json>
          request_id?: string
          response?: Json | null
        }
        Relationships: []
      }
      pharmacy_order_items: {
        Row: {
          amount: number | null
          batch_no: string | null
          discount: number | null
          gst_percent: number | null
          hospital_id: string
          id: string
          medicine_id: string | null
          medicine_name: string
          mrp: number | null
          net_amount: number | null
          order_id: string
          original_sale_item_id: string | null
          prescription_item_id: string | null
          quantity: number
          return_condition: string | null
          tax_amount: number | null
          unit_price: number | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          batch_no?: string | null
          discount?: number | null
          gst_percent?: number | null
          hospital_id: string
          id?: string
          medicine_id?: string | null
          medicine_name: string
          mrp?: number | null
          net_amount?: number | null
          order_id: string
          original_sale_item_id?: string | null
          prescription_item_id?: string | null
          quantity?: number
          return_condition?: string | null
          tax_amount?: number | null
          unit_price?: number | null
        }
        Update: {
          amount?: number | null
          batch_no?: string | null
          discount?: number | null
          gst_percent?: number | null
          hospital_id?: string
          id?: string
          medicine_id?: string | null
          medicine_name?: string
          mrp?: number | null
          net_amount?: number | null
          order_id?: string
          original_sale_item_id?: string | null
          prescription_item_id?: string | null
          quantity?: number
          return_condition?: string | null
          tax_amount?: number | null
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pharmacy_order_items_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pharmacy_order_items_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pharmacy_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "pharmacy_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      pharmacy_orders: {
        Row: {
          admission_id: string | null
          age: number | null
          amount_paid: number
          amount_refunded: number
          completed_at: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          customer_mobile: string
          customer_name: string
          daycare_session_id: string | null
          discount: number | null
          doctor_name: string | null
          gender: string | null
          gst_amount: number | null
          hospital_id: string
          id: string
          invoice_no: string
          issue_date: string
          issue_type: string
          mobile: string | null
          net_amount: number | null
          original_sale_id: string | null
          patient_id: string | null
          patient_name: string
          payment_mode: string | null
          payment_status: string
          payments: NonNullable<Json>
          posting_payload: Json | null
          posting_request_id: string | null
          prescription_order_id: string | null
          prescription_scan_id: string | null
          registration_number: string | null
          return_reason: string | null
          sale_channel: string
          status: string
          total_amount: number | null
        }
        ComputedFields: never
        Insert: {
          admission_id?: string | null
          age?: number | null
          amount_paid?: number
          amount_refunded?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          customer_mobile?: string
          customer_name?: string
          daycare_session_id?: string | null
          discount?: number | null
          doctor_name?: string | null
          gender?: string | null
          gst_amount?: number | null
          hospital_id: string
          id?: string
          invoice_no?: string
          issue_date?: string
          issue_type?: string
          mobile?: string | null
          net_amount?: number | null
          original_sale_id?: string | null
          patient_id?: string | null
          patient_name: string
          payment_mode?: string | null
          payment_status?: string
          payments?: NonNullable<Json>
          posting_payload?: Json | null
          posting_request_id?: string | null
          prescription_order_id?: string | null
          prescription_scan_id?: string | null
          registration_number?: string | null
          return_reason?: string | null
          sale_channel?: string
          status?: string
          total_amount?: number | null
        }
        Update: {
          admission_id?: string | null
          age?: number | null
          amount_paid?: number
          amount_refunded?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          customer_mobile?: string
          customer_name?: string
          daycare_session_id?: string | null
          discount?: number | null
          doctor_name?: string | null
          gender?: string | null
          gst_amount?: number | null
          hospital_id?: string
          id?: string
          invoice_no?: string
          issue_date?: string
          issue_type?: string
          mobile?: string | null
          net_amount?: number | null
          original_sale_id?: string | null
          patient_id?: string | null
          patient_name?: string
          payment_mode?: string | null
          payment_status?: string
          payments?: NonNullable<Json>
          posting_payload?: Json | null
          posting_request_id?: string | null
          prescription_order_id?: string | null
          prescription_scan_id?: string | null
          registration_number?: string | null
          return_reason?: string | null
          sale_channel?: string
          status?: string
          total_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pharmacy_orders_daycare_session_id_fkey"
            columns: ["daycare_session_id"]
            isOneToOne: false
            referencedRelation: "daycare_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pharmacy_orders_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      pharmacy_payment_events: {
        Row: {
          actor_id: string
          actor_name: string
          amount: number
          created_at: string
          hospital_id: string
          id: string
          kind: string
          mode: string
          original_sale_id: string | null
          reference_no: string | null
          sale_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          actor_name?: string
          amount: number
          created_at?: string
          hospital_id: string
          id?: string
          kind: string
          mode: string
          original_sale_id?: string | null
          reference_no?: string | null
          sale_id: string
        }
        Update: {
          actor_id?: string
          actor_name?: string
          amount?: number
          created_at?: string
          hospital_id?: string
          id?: string
          kind?: string
          mode?: string
          original_sale_id?: string | null
          reference_no?: string | null
          sale_id?: string
        }
        Relationships: []
      }
      pharmacy_stock_movements: {
        Row: {
          actor_id: string | null
          actor_name: string
          batch_no: string | null
          created_at: string
          expiry_date: string | null
          hospital_id: string
          id: string
          medicine_id: string
          movement_type: string
          quantity: number
          reason: string
          source_id: string
          source_table: string
          stock_after: number
          stock_before: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_name?: string
          batch_no?: string | null
          created_at?: string
          expiry_date?: string | null
          hospital_id: string
          id?: string
          medicine_id: string
          movement_type: string
          quantity: number
          reason: string
          source_id: string
          source_table: string
          stock_after: number
          stock_before: number
        }
        Update: {
          actor_id?: string | null
          actor_name?: string
          batch_no?: string | null
          created_at?: string
          expiry_date?: string | null
          hospital_id?: string
          id?: string
          medicine_id?: string
          movement_type?: string
          quantity?: number
          reason?: string
          source_id?: string
          source_table?: string
          stock_after?: number
          stock_before?: number
        }
        Relationships: []
      }
      pharmacy_workspace_scans: {
        Row: {
          ai_confidence: number | null
          billing_status: string
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          doctor_json: NonNullable<Json>
          hospital_id: string
          id: string
          items_json: NonNullable<Json>
          linked_order_id: string | null
          notes: string | null
          owner_user_id: string
          page_count: number
          patient_json: NonNullable<Json>
          payment_json: NonNullable<Json>
          sale_type: string
          source_files: NonNullable<Json>
          stage: string
          totals_json: NonNullable<Json>
          updated_at: string
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          ai_confidence?: number | null
          billing_status?: string
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          doctor_json?: NonNullable<Json>
          hospital_id: string
          id?: string
          items_json?: NonNullable<Json>
          linked_order_id?: string | null
          notes?: string | null
          owner_user_id: string
          page_count?: number
          patient_json?: NonNullable<Json>
          payment_json?: NonNullable<Json>
          sale_type?: string
          source_files?: NonNullable<Json>
          stage?: string
          totals_json?: NonNullable<Json>
          updated_at?: string
          verification_status?: string
        }
        Update: {
          ai_confidence?: number | null
          billing_status?: string
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          doctor_json?: NonNullable<Json>
          hospital_id?: string
          id?: string
          items_json?: NonNullable<Json>
          linked_order_id?: string | null
          notes?: string | null
          owner_user_id?: string
          page_count?: number
          patient_json?: NonNullable<Json>
          payment_json?: NonNullable<Json>
          sale_type?: string
          source_files?: NonNullable<Json>
          stage?: string
          totals_json?: NonNullable<Json>
          updated_at?: string
          verification_status?: string
        }
        Relationships: []
      }
      prescription_corrections: {
        Row: {
          ai_text: string
          created_at: string
          created_by: string | null
          doctor_name: string
          hospital_id: string
          id: string
          last_used_at: string
          medicine_id: string | null
          medicine_name: string
          picks: number
        }
        ComputedFields: never
        Insert: {
          ai_text: string
          created_at?: string
          created_by?: string | null
          doctor_name?: string
          hospital_id: string
          id?: string
          last_used_at?: string
          medicine_id?: string | null
          medicine_name?: string
          picks?: number
        }
        Update: {
          ai_text?: string
          created_at?: string
          created_by?: string | null
          doctor_name?: string
          hospital_id?: string
          id?: string
          last_used_at?: string
          medicine_id?: string | null
          medicine_name?: string
          picks?: number
        }
        Relationships: [
          {
            foreignKeyName: "prescription_corrections_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
        ]
      }
      prescription_order_items: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_by_name: string | null
          created_at: string
          dosage: string | null
          duration: string | null
          frequency: string | null
          hospital_id: string
          id: string
          instructions: string | null
          medicine_id: string | null
          medicine_name: string
          order_id: string
          quantity: number
          quantity_dispensed: number
          route: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_name?: string | null
          created_at?: string
          dosage?: string | null
          duration?: string | null
          frequency?: string | null
          hospital_id: string
          id?: string
          instructions?: string | null
          medicine_id?: string | null
          medicine_name: string
          order_id: string
          quantity?: number
          quantity_dispensed?: number
          route?: string | null
          status?: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_name?: string | null
          created_at?: string
          dosage?: string | null
          duration?: string | null
          frequency?: string | null
          hospital_id?: string
          id?: string
          instructions?: string | null
          medicine_id?: string | null
          medicine_name?: string
          order_id?: string
          quantity?: number
          quantity_dispensed?: number
          route?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "prescription_order_items_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescription_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "prescription_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      prescription_orders: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          admission_id: string | null
          appointment_id: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_by_name: string | null
          completed_at: string | null
          created_at: string
          daycare_session_id: string | null
          diagnosis: string | null
          dispensed_at: string | null
          dispensed_by: string | null
          dispensed_by_name: string | null
          doctor_name: string
          hospital_id: string
          id: string
          mobile: string | null
          ordered_by: string | null
          ordered_by_name: string | null
          patient_id: string | null
          patient_name: string
          pharmacy_order_id: string | null
          pharmacy_request_id: string | null
          prescribed_at: string
          prescription_payload: Json | null
          registration_number: string
          source: string
          status: string
          updated_at: string
          ward_bed: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          admission_id?: string | null
          appointment_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_name?: string | null
          completed_at?: string | null
          created_at?: string
          daycare_session_id?: string | null
          diagnosis?: string | null
          dispensed_at?: string | null
          dispensed_by?: string | null
          dispensed_by_name?: string | null
          doctor_name?: string
          hospital_id: string
          id?: string
          mobile?: string | null
          ordered_by?: string | null
          ordered_by_name?: string | null
          patient_id?: string | null
          patient_name?: string
          pharmacy_order_id?: string | null
          pharmacy_request_id?: string | null
          prescribed_at?: string
          prescription_payload?: Json | null
          registration_number?: string
          source?: string
          status?: string
          updated_at?: string
          ward_bed?: string | null
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          admission_id?: string | null
          appointment_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_name?: string | null
          completed_at?: string | null
          created_at?: string
          daycare_session_id?: string | null
          diagnosis?: string | null
          dispensed_at?: string | null
          dispensed_by?: string | null
          dispensed_by_name?: string | null
          doctor_name?: string
          hospital_id?: string
          id?: string
          mobile?: string | null
          ordered_by?: string | null
          ordered_by_name?: string | null
          patient_id?: string | null
          patient_name?: string
          pharmacy_order_id?: string | null
          pharmacy_request_id?: string | null
          prescribed_at?: string
          prescription_payload?: Json | null
          registration_number?: string
          source?: string
          status?: string
          updated_at?: string
          ward_bed?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prescription_orders_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescription_orders_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescription_orders_daycare_session_id_fkey"
            columns: ["daycare_session_id"]
            isOneToOne: false
            referencedRelation: "daycare_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescription_orders_pharmacy_order_id_fkey"
            columns: ["pharmacy_order_id"]
            isOneToOne: false
            referencedRelation: "pharmacy_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      prescription_scans: {
        Row: {
          barcode_verifications: Json | null
          corrections: Json | null
          created_at: string
          device_info: string | null
          dispensed_at: string | null
          dispensed_by: string | null
          dispensed_by_name: string | null
          doctor_name: string | null
          enhanced_file_path: string | null
          extracted_payload: NonNullable<Json>
          hospital_id: string
          hospital_name: string | null
          id: string
          manual_corrections: NonNullable<Json>
          notes: string | null
          pages: Json | null
          patient_id: string | null
          patient_name: string | null
          payment_id: string | null
          pharmacy_order_id: string | null
          prescription_date: string | null
          registration_number: string | null
          scanned_by: string | null
          scanned_by_name: string | null
          source_file_mime: string | null
          source_file_path: string | null
          status: string
          substitutions: NonNullable<Json>
          updated_at: string
          verified_by: string | null
          verified_by_name: string | null
          verified_items: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          barcode_verifications?: Json | null
          corrections?: Json | null
          created_at?: string
          device_info?: string | null
          dispensed_at?: string | null
          dispensed_by?: string | null
          dispensed_by_name?: string | null
          doctor_name?: string | null
          enhanced_file_path?: string | null
          extracted_payload?: NonNullable<Json>
          hospital_id: string
          hospital_name?: string | null
          id?: string
          manual_corrections?: NonNullable<Json>
          notes?: string | null
          pages?: Json | null
          patient_id?: string | null
          patient_name?: string | null
          payment_id?: string | null
          pharmacy_order_id?: string | null
          prescription_date?: string | null
          registration_number?: string | null
          scanned_by?: string | null
          scanned_by_name?: string | null
          source_file_mime?: string | null
          source_file_path?: string | null
          status?: string
          substitutions?: NonNullable<Json>
          updated_at?: string
          verified_by?: string | null
          verified_by_name?: string | null
          verified_items?: NonNullable<Json>
        }
        Update: {
          barcode_verifications?: Json | null
          corrections?: Json | null
          created_at?: string
          device_info?: string | null
          dispensed_at?: string | null
          dispensed_by?: string | null
          dispensed_by_name?: string | null
          doctor_name?: string | null
          enhanced_file_path?: string | null
          extracted_payload?: NonNullable<Json>
          hospital_id?: string
          hospital_name?: string | null
          id?: string
          manual_corrections?: NonNullable<Json>
          notes?: string | null
          pages?: Json | null
          patient_id?: string | null
          patient_name?: string | null
          payment_id?: string | null
          pharmacy_order_id?: string | null
          prescription_date?: string | null
          registration_number?: string | null
          scanned_by?: string | null
          scanned_by_name?: string | null
          source_file_mime?: string | null
          source_file_path?: string | null
          status?: string
          substitutions?: NonNullable<Json>
          updated_at?: string
          verified_by?: string | null
          verified_by_name?: string | null
          verified_items?: NonNullable<Json>
        }
        Relationships: []
      }
      prescriptions: {
        Row: {
          appointment_id: string
          created_at: string
          dosage: string | null
          duration: string | null
          frequency: string | null
          hospital_id: string
          id: string
          instructions: string | null
          medicine: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          created_at?: string
          dosage?: string | null
          duration?: string | null
          frequency?: string | null
          hospital_id: string
          id?: string
          instructions?: string | null
          medicine: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          dosage?: string | null
          duration?: string | null
          frequency?: string | null
          hospital_id?: string
          id?: string
          instructions?: string | null
          medicine?: string
        }
        Relationships: [
          {
            foreignKeyName: "prescriptions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      problem_master: {
        Row: {
          created_at: string
          icon: string
          id: string
          name: string
          sort_order: number
          specialty: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          icon?: string
          id?: string
          name: string
          sort_order?: number
          specialty?: string
        }
        Update: {
          created_at?: string
          icon?: string
          id?: string
          name?: string
          sort_order?: number
          specialty?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name: string
          id?: string
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      purchase_bill_items: {
        Row: {
          ai_confidence: number | null
          amount: number
          batch_no: string | null
          brand_name: string | null
          created_at: string
          expiry_date: string | null
          free_quantity: number
          generic_name: string | null
          gst_percent: number
          hospital_id: string
          hsn_code: string | null
          id: string
          manufacturer: string | null
          medicine_id: string | null
          medicine_name: string
          mfg_date: string | null
          mrp: number
          pack_size: string | null
          purchase_bill_id: string
          purchase_rate: number
          quantity: number
          selling_rate: number | null
          strength: string | null
        }
        ComputedFields: never
        Insert: {
          ai_confidence?: number | null
          amount?: number
          batch_no?: string | null
          brand_name?: string | null
          created_at?: string
          expiry_date?: string | null
          free_quantity?: number
          generic_name?: string | null
          gst_percent?: number
          hospital_id: string
          hsn_code?: string | null
          id?: string
          manufacturer?: string | null
          medicine_id?: string | null
          medicine_name: string
          mfg_date?: string | null
          mrp?: number
          pack_size?: string | null
          purchase_bill_id: string
          purchase_rate?: number
          quantity?: number
          selling_rate?: number | null
          strength?: string | null
        }
        Update: {
          ai_confidence?: number | null
          amount?: number
          batch_no?: string | null
          brand_name?: string | null
          created_at?: string
          expiry_date?: string | null
          free_quantity?: number
          generic_name?: string | null
          gst_percent?: number
          hospital_id?: string
          hsn_code?: string | null
          id?: string
          manufacturer?: string | null
          medicine_id?: string | null
          medicine_name?: string
          mfg_date?: string | null
          mrp?: number
          pack_size?: string | null
          purchase_bill_id?: string
          purchase_rate?: number
          quantity?: number
          selling_rate?: number | null
          strength?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_bill_items_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_bill_items_purchase_bill_id_fkey"
            columns: ["purchase_bill_id"]
            isOneToOne: false
            referencedRelation: "purchase_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_bills: {
        Row: {
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          approved_by_name: string | null
          bill_date: string
          bill_type: string
          created_at: string
          credit_amount: number
          credit_days: number
          device_info: string | null
          discount: number | null
          due_date: string | null
          employee_id: string | null
          extracted_payload: Json | null
          gst_amount: number | null
          hospital_id: string
          id: string
          imported_at: string | null
          imported_by: string | null
          invoice_file_url: string | null
          invoice_no: string | null
          manual_corrections: Json | null
          net_payable: number | null
          notes: string | null
          outstanding_amount: number
          paid_amount: number
          payment_mode: string | null
          payment_status: string | null
          payment_terms: string | null
          po_number: string | null
          received_date: string | null
          round_off: number | null
          source_files: Json | null
          subtotal: number | null
          supplier_address: string | null
          supplier_contact: string | null
          supplier_gst: string | null
          total_amount: number
          updated_at: string
          vendor: string
          vendor_id: string | null
          verified_by: string | null
          verified_by_name: string | null
          warnings: Json | null
        }
        ComputedFields: never
        Insert: {
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          bill_date?: string
          bill_type?: string
          created_at?: string
          credit_amount?: number
          credit_days?: number
          device_info?: string | null
          discount?: number | null
          due_date?: string | null
          employee_id?: string | null
          extracted_payload?: Json | null
          gst_amount?: number | null
          hospital_id: string
          id?: string
          imported_at?: string | null
          imported_by?: string | null
          invoice_file_url?: string | null
          invoice_no?: string | null
          manual_corrections?: Json | null
          net_payable?: number | null
          notes?: string | null
          outstanding_amount?: number
          paid_amount?: number
          payment_mode?: string | null
          payment_status?: string | null
          payment_terms?: string | null
          po_number?: string | null
          received_date?: string | null
          round_off?: number | null
          source_files?: Json | null
          subtotal?: number | null
          supplier_address?: string | null
          supplier_contact?: string | null
          supplier_gst?: string | null
          total_amount?: number
          updated_at?: string
          vendor?: string
          vendor_id?: string | null
          verified_by?: string | null
          verified_by_name?: string | null
          warnings?: Json | null
        }
        Update: {
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_by_name?: string | null
          bill_date?: string
          bill_type?: string
          created_at?: string
          credit_amount?: number
          credit_days?: number
          device_info?: string | null
          discount?: number | null
          due_date?: string | null
          employee_id?: string | null
          extracted_payload?: Json | null
          gst_amount?: number | null
          hospital_id?: string
          id?: string
          imported_at?: string | null
          imported_by?: string | null
          invoice_file_url?: string | null
          invoice_no?: string | null
          manual_corrections?: Json | null
          net_payable?: number | null
          notes?: string | null
          outstanding_amount?: number
          paid_amount?: number
          payment_mode?: string | null
          payment_status?: string | null
          payment_terms?: string | null
          po_number?: string | null
          received_date?: string | null
          round_off?: number | null
          source_files?: Json | null
          subtotal?: number | null
          supplier_address?: string | null
          supplier_contact?: string | null
          supplier_gst?: string | null
          total_amount?: number
          updated_at?: string
          vendor?: string
          vendor_id?: string | null
          verified_by?: string | null
          verified_by_name?: string | null
          warnings?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_bills_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_bills_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_return_items: {
        Row: {
          batch_no: string | null
          created_at: string
          expiry_date: string | null
          hospital_id: string
          id: string
          medicine_id: string | null
          medicine_name: string
          purchase_bill_item_id: string | null
          purchase_return_id: string
          quantity: number
          rate: number
          value: number
        }
        ComputedFields: never
        Insert: {
          batch_no?: string | null
          created_at?: string
          expiry_date?: string | null
          hospital_id: string
          id?: string
          medicine_id?: string | null
          medicine_name: string
          purchase_bill_item_id?: string | null
          purchase_return_id: string
          quantity?: number
          rate?: number
          value?: number
        }
        Update: {
          batch_no?: string | null
          created_at?: string
          expiry_date?: string | null
          hospital_id?: string
          id?: string
          medicine_id?: string | null
          medicine_name?: string
          purchase_bill_item_id?: string | null
          purchase_return_id?: string
          quantity?: number
          rate?: number
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_return_items_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_return_items_purchase_bill_item_id_fkey"
            columns: ["purchase_bill_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_bill_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_return_items_purchase_return_id_fkey"
            columns: ["purchase_return_id"]
            isOneToOne: false
            referencedRelation: "purchase_returns"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_returns: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string | null
          hospital_id: string
          id: string
          purchase_bill_id: string
          reason: string | null
          return_date: string
          return_no: string | null
          total_value: number
          vendor_id: string | null
          vendor_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          hospital_id: string
          id?: string
          purchase_bill_id: string
          reason?: string | null
          return_date?: string
          return_no?: string | null
          total_value?: number
          vendor_id?: string | null
          vendor_name?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          hospital_id?: string
          id?: string
          purchase_bill_id?: string
          reason?: string | null
          return_date?: string
          return_no?: string | null
          total_value?: number
          vendor_id?: string | null
          vendor_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_returns_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_returns_purchase_bill_id_fkey"
            columns: ["purchase_bill_id"]
            isOneToOne: false
            referencedRelation: "purchase_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_returns_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      registration_counters: {
        Row: {
          counter: number
          hospital_id: string
        }
        ComputedFields: never
        Insert: {
          counter?: number
          hospital_id: string
        }
        Update: {
          counter?: number
          hospital_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "registration_counters_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: true
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      salary_advances: {
        Row: {
          amount: number
          approved_by: string | null
          created_at: string
          hospital_id: string
          id: string
          monthly_deduction: number | null
          reason: string | null
          repayment_months: number | null
          request_date: string
          staff_id: string
          staff_name: string
          status: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_by?: string | null
          created_at?: string
          hospital_id: string
          id?: string
          monthly_deduction?: number | null
          reason?: string | null
          repayment_months?: number | null
          request_date?: string
          staff_id: string
          staff_name: string
          status?: string | null
        }
        Update: {
          amount?: number
          approved_by?: string | null
          created_at?: string
          hospital_id?: string
          id?: string
          monthly_deduction?: number | null
          reason?: string | null
          repayment_months?: number | null
          request_date?: string
          staff_id?: string
          staff_name?: string
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "salary_advances_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_advances_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      salary_records: {
        Row: {
          advance: number | null
          base_salary: number | null
          created_at: string
          da: number | null
          deductions: number | null
          esi: number | null
          hospital_id: string
          hra: number | null
          id: string
          month: string
          net_salary: number | null
          overtime: number | null
          paid_date: string | null
          pf: number | null
          special_allowance: number | null
          staff_id: string
          staff_name: string
          status: string | null
          tax: number | null
        }
        ComputedFields: never
        Insert: {
          advance?: number | null
          base_salary?: number | null
          created_at?: string
          da?: number | null
          deductions?: number | null
          esi?: number | null
          hospital_id: string
          hra?: number | null
          id?: string
          month: string
          net_salary?: number | null
          overtime?: number | null
          paid_date?: string | null
          pf?: number | null
          special_allowance?: number | null
          staff_id: string
          staff_name: string
          status?: string | null
          tax?: number | null
        }
        Update: {
          advance?: number | null
          base_salary?: number | null
          created_at?: string
          da?: number | null
          deductions?: number | null
          esi?: number | null
          hospital_id?: string
          hra?: number | null
          id?: string
          month?: string
          net_salary?: number | null
          overtime?: number | null
          paid_date?: string | null
          pf?: number | null
          special_allowance?: number | null
          staff_id?: string
          staff_name?: string
          status?: string | null
          tax?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "salary_records_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_records_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      scanner_corrections: {
        Row: {
          ai_value: string | null
          corrected_value: string | null
          created_at: string
          field: string
          hospital_id: string
          id: string
          medicine_id: string | null
          source_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_value?: string | null
          corrected_value?: string | null
          created_at?: string
          field: string
          hospital_id: string
          id?: string
          medicine_id?: string | null
          source_type: string
          user_id: string
        }
        Update: {
          ai_value?: string | null
          corrected_value?: string | null
          created_at?: string
          field?: string
          hospital_id?: string
          id?: string
          medicine_id?: string | null
          source_type?: string
          user_id?: string
        }
        Relationships: []
      }
      specializations: {
        Row: {
          created_at: string
          created_by: string | null
          hospital_id: string | null
          id: string
          is_global: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          hospital_id?: string | null
          id?: string
          is_global?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          hospital_id?: string | null
          id?: string
          is_global?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "specializations_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_members: {
        Row: {
          aadhar_no: string | null
          address: string | null
          bank_account: string | null
          bank_name: string | null
          base_salary: number | null
          blood_group: string | null
          consultation_fee: number
          created_at: string
          department: string | null
          designation: string | null
          email: string | null
          emergency_contact: string | null
          employee_id: string
          employment_type: string | null
          hospital_id: string
          id: string
          ifsc_code: string | null
          joining_date: string | null
          name: string
          pan_no: string | null
          phone: string | null
          qualification: string | null
          role: string
          specialization: string | null
          status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aadhar_no?: string | null
          address?: string | null
          bank_account?: string | null
          bank_name?: string | null
          base_salary?: number | null
          blood_group?: string | null
          consultation_fee?: number
          created_at?: string
          department?: string | null
          designation?: string | null
          email?: string | null
          emergency_contact?: string | null
          employee_id: string
          employment_type?: string | null
          hospital_id: string
          id?: string
          ifsc_code?: string | null
          joining_date?: string | null
          name: string
          pan_no?: string | null
          phone?: string | null
          qualification?: string | null
          role?: string
          specialization?: string | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          aadhar_no?: string | null
          address?: string | null
          bank_account?: string | null
          bank_name?: string | null
          base_salary?: number | null
          blood_group?: string | null
          consultation_fee?: number
          created_at?: string
          department?: string | null
          designation?: string | null
          email?: string | null
          emergency_contact?: string | null
          employee_id?: string
          employment_type?: string | null
          hospital_id?: string
          id?: string
          ifsc_code?: string | null
          joining_date?: string | null
          name?: string
          pan_no?: string | null
          phone?: string | null
          qualification?: string | null
          role?: string
          specialization?: string | null
          status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_members_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_specializations: {
        Row: {
          created_at: string
          hospital_id: string
          id: string
          is_primary: boolean
          specialization_id: string
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hospital_id: string
          id?: string
          is_primary?: boolean
          specialization_id: string
          staff_id: string
        }
        Update: {
          created_at?: string
          hospital_id?: string
          id?: string
          is_primary?: boolean
          specialization_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_specializations_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_specializations_specialization_id_fkey"
            columns: ["specialization_id"]
            isOneToOne: false
            referencedRelation: "specializations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_specializations_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_adjustment_audit: {
        Row: {
          action: string
          actor_id: string
          actor_name: string
          adjustment_id: string
          created_at: string
          hospital_id: string
          id: string
          note: string
          source: string
          stock_after: number | null
          stock_before: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          actor_name: string
          adjustment_id: string
          created_at?: string
          hospital_id: string
          id?: string
          note?: string
          source: string
          stock_after?: number | null
          stock_before?: number | null
        }
        Update: {
          action?: string
          actor_id?: string
          actor_name?: string
          adjustment_id?: string
          created_at?: string
          hospital_id?: string
          id?: string
          note?: string
          source?: string
          stock_after?: number | null
          stock_before?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustment_audit_adjustment_id_fkey"
            columns: ["adjustment_id"]
            isOneToOne: false
            referencedRelation: "stock_adjustments"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_adjustments: {
        Row: {
          batch_no: string
          created_at: string
          direction: string
          hospital_id: string
          id: string
          item_id: string
          item_name: string
          notes: string
          quantity: number
          reason: string
          requested_by: string | null
          requested_by_name: string
          review_notes: string
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_name: string
          source: string
          status: string
          stock_after: number | null
          stock_before: number | null
        }
        ComputedFields: never
        Insert: {
          batch_no?: string
          created_at?: string
          direction?: string
          hospital_id: string
          id?: string
          item_id: string
          item_name: string
          notes?: string
          quantity: number
          reason: string
          requested_by?: string | null
          requested_by_name?: string
          review_notes?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string
          source: string
          status?: string
          stock_after?: number | null
          stock_before?: number | null
        }
        Update: {
          batch_no?: string
          created_at?: string
          direction?: string
          hospital_id?: string
          id?: string
          item_id?: string
          item_name?: string
          notes?: string
          quantity?: number
          reason?: string
          requested_by?: string | null
          requested_by_name?: string
          review_notes?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string
          source?: string
          status?: string
          stock_after?: number | null
          stock_before?: number | null
        }
        Relationships: []
      }
      stock_transfers: {
        Row: {
          created_at: string
          from_dept: string
          hospital_id: string
          id: string
          item_id: string | null
          item_name: string
          notes: string | null
          quantity: number
          status: string
          to_dept: string
          transfer_date: string
          transferred_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_dept: string
          hospital_id: string
          id?: string
          item_id?: string | null
          item_name: string
          notes?: string | null
          quantity: number
          status?: string
          to_dept: string
          transfer_date?: string
          transferred_by?: string | null
        }
        Update: {
          created_at?: string
          from_dept?: string
          hospital_id?: string
          id?: string
          item_id?: string | null
          item_name?: string
          notes?: string | null
          quantity?: number
          status?: string
          to_dept?: string
          transfer_date?: string
          transferred_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_attachments: {
        Row: {
          confirmed_at: string | null
          created_at: string
          file_name: string
          hospital_id: string
          id: string
          mime_type: string
          request_key: string
          size_bytes: number
          status: string
          storage_path: string
          ticket_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          created_at?: string
          file_name: string
          hospital_id: string
          id?: string
          mime_type: string
          request_key: string
          size_bytes: number
          status?: string
          storage_path: string
          ticket_id: string
          uploaded_by: string
        }
        Update: {
          confirmed_at?: string | null
          created_at?: string
          file_name?: string
          hospital_id?: string
          id?: string
          mime_type?: string
          request_key?: string
          size_bytes?: number
          status?: string
          storage_path?: string
          ticket_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_attachments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_events: {
        Row: {
          actor_role: string
          actor_user_id: string
          created_at: string
          event_type: string
          hospital_id: string
          id: string
          new_value: string | null
          previous_value: string | null
          request_id: string | null
          ticket_id: string
          visible_to_hospital: boolean
        }
        ComputedFields: never
        Insert: {
          actor_role: string
          actor_user_id: string
          created_at?: string
          event_type: string
          hospital_id: string
          id?: string
          new_value?: string | null
          previous_value?: string | null
          request_id?: string | null
          ticket_id: string
          visible_to_hospital?: boolean
        }
        Update: {
          actor_role?: string
          actor_user_id?: string
          created_at?: string
          event_type?: string
          hospital_id?: string
          id?: string
          new_value?: string | null
          previous_value?: string | null
          request_id?: string | null
          ticket_id?: string
          visible_to_hospital?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_events_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_messages: {
        Row: {
          attachments: NonNullable<Json>
          body: string
          created_at: string
          id: string
          internal_note: boolean
          request_key: string | null
          sender_id: string
          sender_role: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          body: string
          created_at?: string
          id?: string
          internal_note?: boolean
          request_key?: string | null
          sender_id: string
          sender_role: string
          ticket_id: string
        }
        Update: {
          attachments?: NonNullable<Json>
          body?: string
          created_at?: string
          id?: string
          internal_note?: boolean
          request_key?: string | null
          sender_id?: string
          sender_role?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          admin_unread_count: number
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          category: Database["public"]["Enums"]["ticket_category"]
          closed_at: string | null
          contact_number: string | null
          created_at: string
          created_by: string
          description: string | null
          first_response_at: string | null
          hospital_id: string
          hospital_unread_count: number
          id: string
          last_message_at: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          request_key: string | null
          requested_priority:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at: string | null
          sla_due_at: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          ticket_no: string
          triaged_at: string | null
          triaged_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_unread_count?: number
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          category?: Database["public"]["Enums"]["ticket_category"]
          closed_at?: string | null
          contact_number?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          first_response_at?: string | null
          hospital_id: string
          hospital_unread_count?: number
          id?: string
          last_message_at?: string
          priority?: Database["public"]["Enums"]["ticket_priority"]
          request_key?: string | null
          requested_priority?:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at?: string | null
          sla_due_at?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          subject: string
          ticket_no: string
          triaged_at?: string | null
          triaged_by?: string | null
          updated_at?: string
        }
        Update: {
          admin_unread_count?: number
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          category?: Database["public"]["Enums"]["ticket_category"]
          closed_at?: string | null
          contact_number?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          first_response_at?: string | null
          hospital_id?: string
          hospital_unread_count?: number
          id?: string
          last_message_at?: string
          priority?: Database["public"]["Enums"]["ticket_priority"]
          request_key?: string | null
          requested_priority?:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at?: string | null
          sla_due_at?: string | null
          status?: Database["public"]["Enums"]["ticket_status"]
          subject?: string
          ticket_no?: string
          triaged_at?: string | null
          triaged_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      surgical_case_audit: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          case_id: string
          created_at: string
          details: NonNullable<Json>
          hospital_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          case_id: string
          created_at?: string
          details?: NonNullable<Json>
          hospital_id: string
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          case_id?: string
          created_at?: string
          details?: NonNullable<Json>
          hospital_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "surgical_case_audit_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "surgical_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      surgical_cases: {
        Row: {
          actual_procedure: string | null
          admission_id: string
          anaesthesia_type: string | null
          anaesthetist: string | null
          assistant_surgeon: string | null
          blood_loss: string | null
          cancel_reason: string | null
          checklist: NonNullable<Json>
          complications: string | null
          consent_status: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          department: string | null
          end_time: string | null
          estimated_cost: number
          hospital_id: string
          id: string
          implants_used: string | null
          indication_notes: string | null
          op_anaesthetist: string | null
          op_assistant: string | null
          op_surgeon: string | null
          operative_findings: string | null
          patient_id: string | null
          patient_name: string | null
          planned_at: string | null
          post_op_diagnosis: string | null
          post_op_instructions: string | null
          post_op_location: string | null
          pre_op_diagnosis: string
          pre_op_instructions: string | null
          primary_surgeon: string
          priority: string
          procedure_name: string
          procedure_summary: string | null
          registration_number: string | null
          safety_sign_in: NonNullable<Json>
          safety_sign_out: NonNullable<Json>
          safety_time_out: NonNullable<Json>
          specimen_collected: string | null
          start_time: string | null
          status: string
          surgical_site: string | null
          updated_at: string
          updated_by: string | null
          updated_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          actual_procedure?: string | null
          admission_id: string
          anaesthesia_type?: string | null
          anaesthetist?: string | null
          assistant_surgeon?: string | null
          blood_loss?: string | null
          cancel_reason?: string | null
          checklist?: NonNullable<Json>
          complications?: string | null
          consent_status?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          department?: string | null
          end_time?: string | null
          estimated_cost?: number
          hospital_id: string
          id?: string
          implants_used?: string | null
          indication_notes?: string | null
          op_anaesthetist?: string | null
          op_assistant?: string | null
          op_surgeon?: string | null
          operative_findings?: string | null
          patient_id?: string | null
          patient_name?: string | null
          planned_at?: string | null
          post_op_diagnosis?: string | null
          post_op_instructions?: string | null
          post_op_location?: string | null
          pre_op_diagnosis: string
          pre_op_instructions?: string | null
          primary_surgeon: string
          priority?: string
          procedure_name: string
          procedure_summary?: string | null
          registration_number?: string | null
          safety_sign_in?: NonNullable<Json>
          safety_sign_out?: NonNullable<Json>
          safety_time_out?: NonNullable<Json>
          specimen_collected?: string | null
          start_time?: string | null
          status?: string
          surgical_site?: string | null
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Update: {
          actual_procedure?: string | null
          admission_id?: string
          anaesthesia_type?: string | null
          anaesthetist?: string | null
          assistant_surgeon?: string | null
          blood_loss?: string | null
          cancel_reason?: string | null
          checklist?: NonNullable<Json>
          complications?: string | null
          consent_status?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          department?: string | null
          end_time?: string | null
          estimated_cost?: number
          hospital_id?: string
          id?: string
          implants_used?: string | null
          indication_notes?: string | null
          op_anaesthetist?: string | null
          op_assistant?: string | null
          op_surgeon?: string | null
          operative_findings?: string | null
          patient_id?: string | null
          patient_name?: string | null
          planned_at?: string | null
          post_op_diagnosis?: string | null
          post_op_instructions?: string | null
          post_op_location?: string | null
          pre_op_diagnosis?: string
          pre_op_instructions?: string | null
          primary_surgeon?: string
          priority?: string
          procedure_name?: string
          procedure_summary?: string | null
          registration_number?: string | null
          safety_sign_in?: NonNullable<Json>
          safety_sign_out?: NonNullable<Json>
          safety_time_out?: NonNullable<Json>
          specimen_collected?: string | null
          start_time?: string | null
          status?: string
          surgical_site?: string | null
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "surgical_cases_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
        ]
      }
      surgical_entries: {
        Row: {
          admission_id: string
          cost: number | null
          created_at: string
          entry_date: string
          hospital_id: string
          id: string
          notes: string | null
          procedure_name: string
          surgeon: string | null
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          cost?: number | null
          created_at?: string
          entry_date?: string
          hospital_id: string
          id?: string
          notes?: string | null
          procedure_name: string
          surgeon?: string | null
        }
        Update: {
          admission_id?: string
          cost?: number | null
          created_at?: string
          entry_date?: string
          hospital_id?: string
          id?: string
          notes?: string | null
          procedure_name?: string
          surgeon?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "surgical_entries_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "ipd_admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "surgical_entries_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      surgical_templates: {
        Row: {
          content: string
          created_at: string
          hospital_id: string | null
          id: string
          is_active: boolean
          kind: string
          label: string
          procedure_keyword: string | null
          sort_order: number
          specialty: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          hospital_id?: string | null
          id?: string
          is_active?: boolean
          kind: string
          label: string
          procedure_keyword?: string | null
          sort_order?: number
          specialty?: string | null
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          hospital_id?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          label?: string
          procedure_keyword?: string | null
          sort_order?: number
          specialty?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "surgical_templates_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      time_slots: {
        Row: {
          booked_patients: number | null
          hospital_id: string
          id: string
          is_active: boolean | null
          max_patients: number | null
          schedule_id: string
          time: string
        }
        ComputedFields: never
        Insert: {
          booked_patients?: number | null
          hospital_id: string
          id?: string
          is_active?: boolean | null
          max_patients?: number | null
          schedule_id: string
          time: string
        }
        Update: {
          booked_patients?: number | null
          hospital_id?: string
          id?: string
          is_active?: boolean | null
          max_patients?: number | null
          schedule_id?: string
          time?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_slots_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_slots_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "doctor_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      user_access_audit: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          detail: string | null
          hospital_id: string | null
          id: string
          new_value: Json | null
          previous_value: Json | null
          result: string
          target_role_id: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          detail?: string | null
          hospital_id?: string | null
          id?: string
          new_value?: Json | null
          previous_value?: Json | null
          result: string
          target_role_id?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          detail?: string | null
          hospital_id?: string | null
          id?: string
          new_value?: Json | null
          previous_value?: Json | null
          result?: string
          target_role_id?: string | null
          target_user_id?: string | null
        }
        Relationships: []
      }
      user_membership_revocations: {
        Row: {
          deactivated_at: string
          deactivated_by: string
          hospital_id: string
          id: string
          module_ids: string[]
          original_role_id: string
          reactivated_at: string | null
          reactivated_by: string | null
          reactivated_role_id: string | null
          reason: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deactivated_at?: string
          deactivated_by: string
          hospital_id: string
          id?: string
          module_ids?: string[]
          original_role_id: string
          reactivated_at?: string | null
          reactivated_by?: string | null
          reactivated_role_id?: string | null
          reason?: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          deactivated_at?: string
          deactivated_by?: string
          hospital_id?: string
          id?: string
          module_ids?: string[]
          original_role_id?: string
          reactivated_at?: string | null
          reactivated_by?: string | null
          reactivated_role_id?: string | null
          reason?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_membership_revocations_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      user_module_permissions: {
        Row: {
          created_at: string
          hospital_id: string
          id: string
          module_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hospital_id: string
          id?: string
          module_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          hospital_id?: string
          id?: string
          module_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_module_permissions_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          hospital_id: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          hospital_id?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          hospital_id?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_ledger_audit: {
        Row: {
          action: string
          amount: number | null
          created_at: string
          details: NonNullable<Json>
          hospital_id: string
          id: string
          performed_by: string | null
          performed_by_name: string | null
          reference_id: string | null
          reference_no: string | null
          reference_type: string | null
          vendor_id: string | null
          vendor_name: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          amount?: number | null
          created_at?: string
          details?: NonNullable<Json>
          hospital_id: string
          id?: string
          performed_by?: string | null
          performed_by_name?: string | null
          reference_id?: string | null
          reference_no?: string | null
          reference_type?: string | null
          vendor_id?: string | null
          vendor_name?: string | null
        }
        Update: {
          action?: string
          amount?: number | null
          created_at?: string
          details?: NonNullable<Json>
          hospital_id?: string
          id?: string
          performed_by?: string | null
          performed_by_name?: string | null
          reference_id?: string | null
          reference_no?: string | null
          reference_type?: string | null
          vendor_id?: string | null
          vendor_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_ledger_audit_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          created_by_name: string | null
          hospital_id: string
          id: string
          kind: string
          notes: string | null
          paid_on: string
          payment_mode: string
          purchase_bill_id: string | null
          reference_no: string | null
          vendor_id: string | null
          vendor_name: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          hospital_id: string
          id?: string
          kind?: string
          notes?: string | null
          paid_on?: string
          payment_mode?: string
          purchase_bill_id?: string | null
          reference_no?: string | null
          vendor_id?: string | null
          vendor_name?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          hospital_id?: string
          id?: string
          kind?: string
          notes?: string | null
          paid_on?: string
          payment_mode?: string
          purchase_bill_id?: string | null
          reference_no?: string | null
          vendor_id?: string | null
          vendor_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_payments_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_payments_purchase_bill_id_fkey"
            columns: ["purchase_bill_id"]
            isOneToOne: false
            referencedRelation: "purchase_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          address: string | null
          avg_delivery_days: number | null
          categories: string[] | null
          contact: string | null
          contact_person: string | null
          created_at: string
          credit_days: number
          email: string | null
          gst_no: string | null
          hospital_id: string
          id: string
          last_order_date: string | null
          mobile: string | null
          name: string
          payment_terms: string
          rating: number | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          avg_delivery_days?: number | null
          categories?: string[] | null
          contact?: string | null
          contact_person?: string | null
          created_at?: string
          credit_days?: number
          email?: string | null
          gst_no?: string | null
          hospital_id: string
          id?: string
          last_order_date?: string | null
          mobile?: string | null
          name: string
          payment_terms?: string
          rating?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          avg_delivery_days?: number | null
          categories?: string[] | null
          contact?: string | null
          contact_person?: string | null
          created_at?: string
          credit_days?: number
          email?: string | null
          gst_no?: string | null
          hospital_id?: string
          id?: string
          last_order_date?: string | null
          mobile?: string | null
          name?: string
          payment_terms?: string
          rating?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendors_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      vitals: {
        Row: {
          appointment_id: string
          bp: string | null
          height: string | null
          hospital_id: string
          id: string
          pulse: string | null
          recorded_at: string
          spo2: string | null
          temperature: string | null
          weight: string | null
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          bp?: string | null
          height?: string | null
          hospital_id: string
          id?: string
          pulse?: string | null
          recorded_at?: string
          spo2?: string | null
          temperature?: string | null
          weight?: string | null
        }
        Update: {
          appointment_id?: string
          bp?: string | null
          height?: string | null
          hospital_id?: string
          id?: string
          pulse?: string | null
          recorded_at?: string
          spo2?: string | null
          temperature?: string | null
          weight?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vitals_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vitals_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
      wards: {
        Row: {
          charge_per_day: number | null
          created_at: string
          floor: string | null
          hospital_id: string
          id: string
          name: string
          total_beds: number | null
          type: string
        }
        ComputedFields: never
        Insert: {
          charge_per_day?: number | null
          created_at?: string
          floor?: string | null
          hospital_id: string
          id?: string
          name: string
          total_beds?: number | null
          type?: string
        }
        Update: {
          charge_per_day?: number | null
          created_at?: string
          floor?: string | null
          hospital_id?: string
          id?: string
          name?: string
          total_beds?: number | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "wards_hospital_id_fkey"
            columns: ["hospital_id"]
            isOneToOne: false
            referencedRelation: "hospitals"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_prescription_order: { Args: { _order_id: string }; Returns: Json }
      admit_ipd_patient: {
        Args: { _payload: Json; _request_id?: string }
        Returns: Json
      }
      allocate_vendor_advance: {
        Args: { _amount: number; _bill_id: string; _vendor_id: string }
        Returns: Json
      }
      approve_ipd_discharge: {
        Args: { _admission_id: string; _payload: Json }
        Returns: Json
      }
      authorize_hospital_user_action: {
        Args: { _action: string; _role_id: string }
        Returns: string
      }
      billing_master_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_used_at: string
          master_id: string
          use_count: number
        }[]
      }
      book_followup_visit: {
        Args: {
          _appointment_date: string
          _channel?: string
          _entitlement_id: string
          _time_slot?: string
        }
        Returns: Json
      }
      book_opd_appointment:
        | {
            Args: {
              _appointment_date: string
              _check_in_time?: string
              _consultation_fee?: number
              _doctor_schedule_id: string
              _opd_type?: string
              _patient_id?: string
              _patient_name: string
              _payment_mode?: string
              _payment_status?: string
              _registration_number: string
              _time_slot: string
            }
            Returns: Json
          }
        | {
            Args: {
              _appointment_date: string
              _check_in_time?: string
              _chief_complaint?: string
              _consultation_fee?: number
              _doctor_schedule_id: string
              _opd_type?: string
              _patient_id?: string
              _patient_name: string
              _payment_mode?: string
              _payment_status?: string
              _registration_number: string
              _time_slot: string
            }
            Returns: Json
          }
      cancel_ipd_admission: {
        Args: { _admission_id: string; _reason: string }
        Returns: Json
      }
      cancel_ipd_medication_order: {
        Args: { _order_id: string; _reason: string }
        Returns: Json
      }
      cancel_prescription_order_item: {
        Args: { _item_id: string; _reason: string }
        Returns: Json
      }
      complete_prescription_order: {
        Args: { _order_id: string; _pharmacy_order_id?: string }
        Returns: Json
      }
      correct_ipd_record: {
        Args: {
          _admission_id: string
          _correction: Json
          _reason: string
          _record_id: string
          _record_type: string
        }
        Returns: Json
      }
      create_ipd_medication_order: {
        Args: { _admission_id: string; _items: Json }
        Returns: Json
      }
      create_pharmacy_sale: {
        Args: { _items: Json; _order: Json }
        Returns: Json
      }
      create_purchase_return: {
        Args: {
          _bill_id: string
          _items: Json
          _reason?: string
          _return_date?: string
        }
        Returns: Json
      }
      daycare_collect_payment: {
        Args: { _bill_id: string; _client_txn_id?: string; _payments: Json }
        Returns: Json
      }
      daycare_exchange_medicine: {
        Args: {
          _case_item_id: string
          _condition?: string
          _new_medicine_id: string
          _qty: number
          _reason?: string
        }
        Returns: Json
      }
      daycare_is_billing_admin: {
        Args: { _hospital_id: string }
        Returns: boolean
      }
      daycare_issue_consumable: {
        Args: {
          _inventory_item_id: string
          _name?: string
          _qty: number
          _session_id: string
          _unit_price?: number
        }
        Returns: Json
      }
      daycare_issue_medicine: {
        Args: {
          _medicine_id: string
          _qty: number
          _reference?: string
          _session_id: string
          _unit_price?: number
        }
        Returns: Json
      }
      daycare_mark_bill_paid: {
        Args: { _bill_id: string; _payment_mode: string }
        Returns: Json
      }
      daycare_return_consumable: {
        Args: { _case_item_id: string; _condition?: string }
        Returns: Json
      }
      daycare_return_medicine: {
        Args: {
          _case_item_id: string
          _condition?: string
          _qty: number
          _reason?: string
          _reference?: string
        }
        Returns: Json
      }
      daycare_send_medicines_to_pharmacy: {
        Args: { _items: Json; _session_id: string }
        Returns: Json
      }
      deactivate_hospital_user: {
        Args: { _reason: string; _role_id: string }
        Returns: Json
      }
      ensure_vendor: {
        Args: {
          _address?: string
          _contact?: string
          _credit_days?: number
          _gst?: string
          _hospital_id: string
          _name: string
        }
        Returns: string
      }
      expire_followup_entitlements: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_ipd_reconciliation: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_patient_followup_status: {
        Args: { _patient_id?: string; _registration_number?: string }
        Returns: Json
      }
      get_user_hospital_id: { Args: { _user_id: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hospital_reg_prefix: { Args: { _hospital_id: string }; Returns: string }
      hospital_setup_admin: { Args: { _hospital_id: string }; Returns: boolean }
      hospital_user_directory: {
        Args: { _hospital_id: string }
        Returns: {
          deactivated_at: string
          email: string
          full_name: string
          hospital_id: string
          id: string
          module_ids: string[]
          phone: string
          role: string
          status: string
          user_id: string
        }[]
      }
      import_purchase_invoice: {
        Args: { _audit?: Json; _invoice: Json; _items: Json; _supplier: Json }
        Returns: Json
      }
      ipd_actor_name: { Args: Record<PropertyKey, never>; Returns: string }
      ipd_bill_add_custom_item: {
        Args: {
          _bill_id: string
          _category: string
          _description: string
          _note: string
          _quantity: number
          _unit_price: number
        }
        Returns: Json
      }
      ipd_bill_add_payment:
        | {
            Args: {
              _allow_excess: boolean
              _bill_id: string
              _kind: string
              _splits: Json
            }
            Returns: Json
          }
        | {
            Args: {
              _allow_excess: boolean
              _bill_id: string
              _idempotency_key: string
              _kind: string
              _splits: Json
            }
            Returns: Json
          }
      ipd_bill_add_refund: {
        Args: {
          _amount: number
          _bill_id: string
          _mode: string
          _reason: string
          _reference_no?: string
        }
        Returns: Json
      }
      ipd_bill_add_service_item: {
        Args: {
          _bill_id: string
          _master_id: string
          _note?: string
          _quantity?: number
          _service_date?: string
        }
        Returns: Json
      }
      ipd_bill_cancel: {
        Args: { _bill_id: string; _reason: string }
        Returns: Json
      }
      ipd_bill_category_breakdown: { Args: { _bill_id: string }; Returns: Json }
      ipd_bill_finalize: { Args: { _bill_id: string }; Returns: Json }
      ipd_bill_get_or_create: { Args: { _admission_id: string }; Returns: Json }
      ipd_bill_log: {
        Args: {
          _action: string
          _bill_id: string
          _details: Json
          _hospital_id: string
        }
        Returns: undefined
      }
      ipd_bill_post_final_adjustment: {
        Args: {
          _amount: number
          _bill_id: string
          _category: string
          _description: string
          _reason: string
        }
        Returns: Json
      }
      ipd_bill_recalc: { Args: { _bill_id: string }; Returns: Json }
      ipd_bill_remove_item: {
        Args: { _item_id: string; _reason: string }
        Returns: Json
      }
      ipd_bill_set_discount: {
        Args: {
          _approved_by: string
          _bill_id: string
          _reason: string
          _type: string
          _value: number
        }
        Returns: Json
      }
      ipd_bill_set_tax: {
        Args: { _bill_id: string; _tax_rate: number }
        Returns: Json
      }
      ipd_bill_sync_charges: {
        Args: {
          _bill_id: string
          _items: Json
          _settlements: Json
          _sources?: string[]
        }
        Returns: Json
      }
      ipd_discharge_clinical_payload: {
        Args: { _payload: Json }
        Returns: Json
      }
      ipd_require_permission: {
        Args: { _hospital_id: string; _operation: string }
        Returns: undefined
      }
      log_user_access_attempt: {
        Args: {
          _action: string
          _detail: string
          _hospital_id: string
          _result: string
          _target_role_id: string
        }
        Returns: undefined
      }
      next_lab_id: {
        Args: { _hospital_id: string; _kind: string }
        Returns: string
      }
      next_pharmacy_invoice_no: {
        Args: { _hospital_id: string }
        Returns: string
      }
      next_registration_number: {
        Args: { _hospital_id: string }
        Returns: string
      }
      notification_mark_read: { Args: { _ids: string[] }; Returns: number }
      notification_resolve: {
        Args: { _approve: boolean; _id: string; _note?: string }
        Returns: Json
      }
      notify_emit: {
        Args: {
          _dedupe_key?: string
          _event_type: string
          _hospital_id: string
          _level?: string
          _message?: string
          _module: string
          _priority?: string
          _record_id?: string
          _record_type?: string
          _requested_by?: string
          _requested_by_name?: string
          _route?: string
          _target_roles?: string[]
          _target_user_id?: string
          _title: string
        }
        Returns: string
      }
      pharmacy_actor_name: { Args: Record<PropertyKey, never>; Returns: string }
      pharmacy_allocate_vendor_advance: {
        Args: {
          _amount: number
          _bill_id: string
          _request_id?: string
          _vendor_id: string
        }
        Returns: Json
      }
      pharmacy_create_purchase_return: {
        Args: {
          _bill_id: string
          _items: Json
          _reason?: string
          _request_id?: string
          _return_date?: string
        }
        Returns: Json
      }
      pharmacy_log: {
        Args: {
          _action: string
          _after: Json
          _before: Json
          _hospital: string
          _id: string
          _reason: string
          _table: string
        }
        Returns: undefined
      }
      pharmacy_post_sale: {
        Args: { _items: Json; _order: Json; _request_id: string }
        Returns: Json
      }
      pharmacy_record_vendor_payment: {
        Args: {
          _bill_id: string
          _kind?: string
          _notes?: string
          _paid_on?: string
          _request_id?: string
          _splits: Json
          _vendor_id: string
        }
        Returns: Json
      }
      pharmacy_require_permission: {
        Args: { _hospital: string; _operation: string }
        Returns: undefined
      }
      pharmacy_save_prescription: {
        Args: {
          _diagnosis: string
          _encounter_id: string
          _items: Json
          _request_id: string
          _source: string
        }
        Returns: Json
      }
      prescription_order_counts: {
        Args: { _sources?: string[] }
        Returns: {
          cnt: number
          source: string
          status: string
        }[]
      }
      provision_hospital_user: {
        Args: {
          _full_name: string
          _hospital_id: string
          _modules: string[]
          _phone: string
          _role: string
          _user_id: string
        }
        Returns: string
      }
      publish_hospital_setup: {
        Args: {
          _expected_updated_at: string
          _hospital_id: string
          _publish?: boolean
        }
        Returns: Json
      }
      reactivate_hospital_user: {
        Args: { _revocation_id: string }
        Returns: Json
      }
      recalc_daycare_bill: { Args: { _session_id: string }; Returns: undefined }
      recalc_purchase_bill_payable: {
        Args: { _bill_id: string }
        Returns: undefined
      }
      record_hospital_user_action: {
        Args: {
          _action: string
          _detail: string
          _result: string
          _role_id: string
        }
        Returns: undefined
      }
      record_ipd_medication_administration: {
        Args: {
          _admission_id: string
          _order_item_id: string
          _reason: string
          _request_id: string
          _scheduled_at: string
          _status: string
        }
        Returns: Json
      }
      record_ipd_observation: {
        Args: { _admission_id: string; _request_id: string; _values: Json }
        Returns: Json
      }
      record_medicine_pick: {
        Args: { _medicine_id: string; _query?: string }
        Returns: undefined
      }
      record_prescription_dispense: {
        Args: { _items: Json; _order_id: string; _pharmacy_order_id?: string }
        Returns: Json
      }
      record_rx_correction: {
        Args: {
          _ai_text: string
          _doctor_name: string
          _medicine_id: string
          _medicine_name: string
        }
        Returns: undefined
      }
      record_vendor_payment: {
        Args: {
          _bill_id: string
          _kind?: string
          _notes?: string
          _paid_on?: string
          _splits: Json
          _vendor_id: string
        }
        Returns: Json
      }
      request_stock_adjustment: {
        Args: {
          _batch_no: string
          _direction: string
          _item_id: string
          _notes: string
          _quantity: number
          _reason: string
          _source: string
        }
        Returns: Json
      }
      reschedule_appointment: {
        Args: {
          _appointment_id: string
          _new_date: string
          _new_time_slot: string
          _reason?: string
        }
        Returns: Json
      }
      review_ipd_reconciliation: {
        Args: { _admission_id: string; _decision: string; _reason: string }
        Returns: Json
      }
      review_stock_adjustment: {
        Args: { _adjustment_id: string; _approve: boolean; _notes: string }
        Returns: Json
      }
      save_clinic_slot_config: {
        Args: {
          _available_from: string
          _available_to: string
          _schedule_date: string
          _schedule_id: string
          _slots: Json
        }
        Returns: undefined
      }
      save_hospital_setup: {
        Args: {
          _expected_updated_at?: string
          _hospital_id: string
          _payload: Json
        }
        Returns: Json
      }
      save_ipd_discharge: {
        Args: { _admission_id: string; _finalize?: boolean; _payload: Json }
        Returns: Json
      }
      set_ipd_bed_maintenance: {
        Args: { _bed_id: string; _maintenance: boolean }
        Returns: Json
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      sign_ipd_doctor_note: { Args: { _note_id: string }; Returns: Json }
      stock_adjustment_allowed: {
        Args: { _action: string; _hospital: string; _source: string }
        Returns: boolean
      }
      support_archive: {
        Args: { _ticket_id: string }
        Returns: {
          admin_unread_count: number
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          category: Database["public"]["Enums"]["ticket_category"]
          closed_at: string | null
          contact_number: string | null
          created_at: string
          created_by: string
          description: string | null
          first_response_at: string | null
          hospital_id: string
          hospital_unread_count: number
          id: string
          last_message_at: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          request_key: string | null
          requested_priority:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at: string | null
          sla_due_at: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          ticket_no: string
          triaged_at: string | null
          triaged_by: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_tickets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      support_assign: {
        Args: { _assignee: string; _ticket_id: string }
        Returns: {
          admin_unread_count: number
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          category: Database["public"]["Enums"]["ticket_category"]
          closed_at: string | null
          contact_number: string | null
          created_at: string
          created_by: string
          description: string | null
          first_response_at: string | null
          hospital_id: string
          hospital_unread_count: number
          id: string
          last_message_at: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          request_key: string | null
          requested_priority:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at: string | null
          sla_due_at: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          ticket_no: string
          triaged_at: string | null
          triaged_by: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_tickets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      support_can_read_object: { Args: { _name: string }; Returns: boolean }
      support_can_upload_object: { Args: { _name: string }; Returns: boolean }
      support_change_status: {
        Args: {
          _expected: Database["public"]["Enums"]["ticket_status"]
          _new: Database["public"]["Enums"]["ticket_status"]
          _request_key?: string
          _ticket_id: string
        }
        Returns: {
          admin_unread_count: number
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          category: Database["public"]["Enums"]["ticket_category"]
          closed_at: string | null
          contact_number: string | null
          created_at: string
          created_by: string
          description: string | null
          first_response_at: string | null
          hospital_id: string
          hospital_unread_count: number
          id: string
          last_message_at: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          request_key: string | null
          requested_priority:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at: string | null
          sla_due_at: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          ticket_no: string
          triaged_at: string | null
          triaged_by: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_tickets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      support_confirm_attachment: {
        Args: { _attachment_id: string }
        Returns: {
          confirmed_at: string | null
          created_at: string
          file_name: string
          hospital_id: string
          id: string
          mime_type: string
          request_key: string
          size_bytes: number
          status: string
          storage_path: string
          ticket_id: string
          uploaded_by: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_ticket_attachments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      support_create_ticket: {
        Args: {
          _category: Database["public"]["Enums"]["ticket_category"]
          _contact_number: string
          _description: string
          _hospital_id: string
          _request_key: string
          _requested_priority: Database["public"]["Enums"]["ticket_priority"]
          _subject: string
        }
        Returns: {
          admin_unread_count: number
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          category: Database["public"]["Enums"]["ticket_category"]
          closed_at: string | null
          contact_number: string | null
          created_at: string
          created_by: string
          description: string | null
          first_response_at: string | null
          hospital_id: string
          hospital_unread_count: number
          id: string
          last_message_at: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          request_key: string | null
          requested_priority:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at: string | null
          sla_due_at: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          ticket_no: string
          triaged_at: string | null
          triaged_by: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_tickets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      support_hospital_reopen: {
        Args: {
          _expected: Database["public"]["Enums"]["ticket_status"]
          _ticket_id: string
        }
        Returns: {
          admin_unread_count: number
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          category: Database["public"]["Enums"]["ticket_category"]
          closed_at: string | null
          contact_number: string | null
          created_at: string
          created_by: string
          description: string | null
          first_response_at: string | null
          hospital_id: string
          hospital_unread_count: number
          id: string
          last_message_at: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          request_key: string | null
          requested_priority:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at: string | null
          sla_due_at: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          ticket_no: string
          triaged_at: string | null
          triaged_by: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_tickets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      support_is_hospital_admin: {
        Args: { _hospital: string; _uid: string }
        Returns: boolean
      }
      support_is_platform: { Args: { _uid: string }; Returns: boolean }
      support_log: {
        Args: {
          _actor: string
          _hospital_id: string
          _new: string
          _prev: string
          _req: string
          _role: string
          _ticket_id: string
          _type: string
          _visible: boolean
        }
        Returns: undefined
      }
      support_log_attachment_access: {
        Args: { _attachment_id: string }
        Returns: string
      }
      support_mark_read: { Args: { _ticket_id: string }; Returns: undefined }
      support_notify_hospital: {
        Args: {
          _event: string
          _hospital_id: string
          _key: string
          _ticket_id: string
          _ticket_no: string
          _title: string
        }
        Returns: undefined
      }
      support_post_message: {
        Args: {
          _body: string
          _internal: boolean
          _request_key: string
          _ticket_id: string
        }
        Returns: {
          attachments: NonNullable<Json>
          body: string
          created_at: string
          id: string
          internal_note: boolean
          request_key: string | null
          sender_id: string
          sender_role: string
          ticket_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_ticket_messages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      support_register_attachment: {
        Args: {
          _file_name: string
          _mime: string
          _request_key: string
          _size: number
          _ticket_id: string
        }
        Returns: {
          confirmed_at: string | null
          created_at: string
          file_name: string
          hospital_id: string
          id: string
          mime_type: string
          request_key: string
          size_bytes: number
          status: string
          storage_path: string
          ticket_id: string
          uploaded_by: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_ticket_attachments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      support_sla_interval: {
        Args: { _p: Database["public"]["Enums"]["ticket_priority"] }
        Returns: string
      }
      support_status_allowed: {
        Args: {
          _from: Database["public"]["Enums"]["ticket_status"]
          _to: Database["public"]["Enums"]["ticket_status"]
        }
        Returns: boolean
      }
      support_triage: {
        Args: {
          _expected_priority: Database["public"]["Enums"]["ticket_priority"]
          _priority: Database["public"]["Enums"]["ticket_priority"]
          _reset_sla?: boolean
          _ticket_id: string
        }
        Returns: {
          admin_unread_count: number
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          category: Database["public"]["Enums"]["ticket_category"]
          closed_at: string | null
          contact_number: string | null
          created_at: string
          created_by: string
          description: string | null
          first_response_at: string | null
          hospital_id: string
          hospital_unread_count: number
          id: string
          last_message_at: string
          priority: Database["public"]["Enums"]["ticket_priority"]
          request_key: string | null
          requested_priority:
            | Database["public"]["Enums"]["ticket_priority"]
            | null
          resolved_at: string | null
          sla_due_at: string | null
          status: Database["public"]["Enums"]["ticket_status"]
          subject: string
          ticket_no: string
          triaged_at: string | null
          triaged_by: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_tickets"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      transfer_ipd_bed: {
        Args: {
          _admission_id: string
          _notes?: string
          _reason?: string
          _to_bed_id: string
        }
        Returns: Json
      }
      uam_is_hospital_admin: {
        Args: { _hospital_id: string; _user_id: string }
        Returns: boolean
      }
      uam_manageable: { Args: { _role: string }; Returns: boolean }
      uam_require_admin: {
        Args: {
          _action: string
          _hospital_id: string
          _target_role?: string
          _target_user?: string
        }
        Returns: undefined
      }
      uam_valid_modules: { Args: { _modules: string[] }; Returns: string[] }
      update_hospital_user: {
        Args: {
          _expected_role: string
          _full_name: string
          _modules: string[]
          _phone: string
          _role: string
          _role_id: string
        }
        Returns: undefined
      }
      upsert_prescription_order: {
        Args: { _appointment_id: string; _diagnosis?: string; _items: Json }
        Returns: Json
      }
      user_in_hospital: {
        Args: { _hospital_id: string; _user_id: string }
        Returns: boolean
      }
      validate_hospital_setup: {
        Args: { _payload: Json; _publish?: boolean }
        Returns: undefined
      }
    }
    Enums: {
      ai_event_status: "success" | "error" | "low_confidence" | "blocked"
      ai_feature:
        | "prescription_scan"
        | "invoice_scan"
        | "universal_search"
        | "voice_transcribe"
        | "medicine_scan"
      app_role:
        | "super_admin"
        | "hospital_admin"
        | "doctor"
        | "nurse"
        | "staff"
        | "lab_technician"
        | "pharmacist"
        | "receptionist"
      subscription_plan: "trial" | "basic" | "professional" | "enterprise"
      subscription_status:
        | "trialing"
        | "active"
        | "past_due"
        | "suspended"
        | "cancelled"
      ticket_category:
        | "bug"
        | "feature"
        | "billing"
        | "ai"
        | "training"
        | "other"
      ticket_priority: "low" | "medium" | "high" | "urgent"
      ticket_status:
        | "open"
        | "in_progress"
        | "waiting_customer"
        | "resolved"
        | "closed"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      ai_event_status: ["success", "error", "low_confidence", "blocked"],
      ai_feature: [
        "prescription_scan",
        "invoice_scan",
        "universal_search",
        "voice_transcribe",
        "medicine_scan",
      ],
      app_role: [
        "super_admin",
        "hospital_admin",
        "doctor",
        "nurse",
        "staff",
        "lab_technician",
        "pharmacist",
        "receptionist",
      ],
      subscription_plan: ["trial", "basic", "professional", "enterprise"],
      subscription_status: [
        "trialing",
        "active",
        "past_due",
        "suspended",
        "cancelled",
      ],
      ticket_category: ["bug", "feature", "billing", "ai", "training", "other"],
      ticket_priority: ["low", "medium", "high", "urgent"],
      ticket_status: [
        "open",
        "in_progress",
        "waiting_customer",
        "resolved",
        "closed",
      ],
    },
  },
} as const

CREATE TABLE public.surgical_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  admission_id uuid NOT NULL REFERENCES public.ipd_admissions(id) ON DELETE CASCADE,
  patient_id uuid,
  patient_name text,
  registration_number text,
  procedure_name text NOT NULL,
  department text,
  primary_surgeon text NOT NULL,
  assistant_surgeon text,
  anaesthetist text,
  planned_at timestamptz,
  surgical_site text,
  pre_op_diagnosis text NOT NULL,
  indication_notes text,
  anaesthesia_type text,
  priority text NOT NULL DEFAULT 'Elective',
  consent_status text NOT NULL DEFAULT 'Pending',
  estimated_cost numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Planned',
  checklist jsonb NOT NULL DEFAULT '{}'::jsonb,
  safety_sign_in jsonb NOT NULL DEFAULT '{}'::jsonb,
  safety_time_out jsonb NOT NULL DEFAULT '{}'::jsonb,
  safety_sign_out jsonb NOT NULL DEFAULT '{}'::jsonb,
  actual_procedure text,
  op_surgeon text,
  op_assistant text,
  op_anaesthetist text,
  start_time text,
  end_time text,
  post_op_diagnosis text,
  operative_findings text,
  procedure_summary text,
  complications text,
  specimen_collected text,
  implants_used text,
  blood_loss text,
  post_op_instructions text,
  post_op_location text,
  cancel_reason text,
  created_by uuid,
  created_by_name text,
  updated_by uuid,
  updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.surgical_cases TO authenticated;
GRANT ALL ON public.surgical_cases TO service_role;
ALTER TABLE public.surgical_cases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "surgical_cases_select" ON public.surgical_cases FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY "surgical_cases_insert" ON public.surgical_cases FOR INSERT TO authenticated
  WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY "surgical_cases_update" ON public.surgical_cases FOR UPDATE TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER set_hospital_id_surgical_cases BEFORE INSERT ON public.surgical_cases
  FOR EACH ROW EXECUTE FUNCTION public.auto_set_hospital_id();
CREATE TRIGGER update_surgical_cases_updated_at BEFORE UPDATE ON public.surgical_cases
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_surgical_cases_admission ON public.surgical_cases(admission_id);
CREATE INDEX idx_surgical_cases_hospital ON public.surgical_cases(hospital_id);

CREATE TABLE public.surgical_case_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  case_id uuid NOT NULL REFERENCES public.surgical_cases(id) ON DELETE CASCADE,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id uuid,
  actor_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.surgical_case_audit TO authenticated;
GRANT ALL ON public.surgical_case_audit TO service_role;
ALTER TABLE public.surgical_case_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "surgical_case_audit_select" ON public.surgical_case_audit FOR SELECT TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY "surgical_case_audit_insert" ON public.surgical_case_audit FOR INSERT TO authenticated
  WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER set_hospital_id_surgical_case_audit BEFORE INSERT ON public.surgical_case_audit
  FOR EACH ROW EXECUTE FUNCTION public.auto_set_hospital_id();

CREATE INDEX idx_surgical_case_audit_case ON public.surgical_case_audit(case_id, created_at DESC);
ALTER TABLE public.surgical_cases ADD COLUMN IF NOT EXISTS pre_op_instructions text;

CREATE TABLE IF NOT EXISTS public.surgical_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid REFERENCES public.hospitals(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('diagnosis','note','instruction')),
  label text NOT NULL,
  content text NOT NULL,
  specialty text,
  procedure_keyword text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.surgical_templates TO authenticated;
GRANT ALL ON public.surgical_templates TO service_role;

ALTER TABLE public.surgical_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Read global and own hospital surgical templates"
ON public.surgical_templates FOR SELECT TO authenticated
USING (hospital_id IS NULL OR hospital_id = public.get_user_hospital_id(auth.uid()));

CREATE POLICY "Manage own hospital surgical templates"
ON public.surgical_templates FOR ALL TO authenticated
USING (hospital_id IS NOT NULL AND hospital_id = public.get_user_hospital_id(auth.uid()))
WITH CHECK (hospital_id IS NOT NULL AND hospital_id = public.get_user_hospital_id(auth.uid()));

CREATE INDEX IF NOT EXISTS idx_surgical_templates_lookup
  ON public.surgical_templates (kind, is_active, specialty, procedure_keyword);

CREATE TRIGGER trg_surgical_templates_updated_at
BEFORE UPDATE ON public.surgical_templates
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.surgical_templates (kind, label, content, specialty, procedure_keyword, sort_order) VALUES
-- clinical note prompts (general)
('note','Reason for surgery','Reason for surgery: ',NULL,NULL,10),
('note','Relevant history','Relevant history: ',NULL,NULL,20),
('note','Previous treatment','Previous treatment: ',NULL,NULL,30),
('note','Important findings','Clinical findings: ',NULL,NULL,40),
('note','Imaging / report summary','Imaging / report summary: ',NULL,NULL,50),
('note','Other clinical notes','Other notes: ',NULL,NULL,60),
-- pre-op instructions (general)
('instruction','Consent','Informed surgical consent to be obtained.',NULL,NULL,10),
('instruction','Site verification','Verify and mark the surgical site before shifting to OT.',NULL,NULL,20),
('instruction','Reports reviewed','Review all relevant investigations and imaging reports.',NULL,NULL,30),
('instruction','Anaesthesia assessment','Confirm pre-anaesthetic assessment and fitness.',NULL,NULL,40),
('instruction','Pre-op preparation','Pre-operative preparation as per hospital protocol.',NULL,NULL,50),
('instruction','Fasting','Fasting as per hospital protocol prior to surgery.',NULL,NULL,60),
('instruction','Blood arrangement','Arrange and reserve blood products if required.',NULL,NULL,70),
-- procedure-specific suggestions
('diagnosis','Acute Appendicitis','Acute Appendicitis',NULL,'appendic',10),
('diagnosis','Symptomatic Cholelithiasis','Symptomatic Cholelithiasis',NULL,'cholecys',10),
('diagnosis','Inguinal Hernia','Inguinal Hernia',NULL,'hernia',10),
('diagnosis','Senile Cataract','Senile Cataract',NULL,'cataract',10),
('diagnosis','Term Pregnancy for LSCS','Term Pregnancy for LSCS',NULL,'lscs',10),
('instruction','Bowel preparation','Bowel preparation as advised.',NULL,'colect',10),
('instruction','Antibiotic prophylaxis note','Pre-operative antibiotic prophylaxis as per protocol.',NULL,'implant',10),
-- specialty-linked diagnosis suggestions
('diagnosis','Chronic Suppurative Otitis Media','Chronic Suppurative Otitis Media','ENT',NULL,20),
('diagnosis','Deviated Nasal Septum','Deviated Nasal Septum','ENT',NULL,20),
('diagnosis','Fracture Shaft of Femur','Fracture Shaft of Femur','Orthopaedics',NULL,20),
('diagnosis','Osteoarthritis Knee','Osteoarthritis Knee','Orthopaedics',NULL,20),
('diagnosis','Renal Calculus','Renal Calculus','Urology',NULL,20),
('diagnosis','Benign Prostatic Hyperplasia','Benign Prostatic Hyperplasia','Urology',NULL,20);
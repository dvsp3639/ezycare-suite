CREATE TABLE public.lab_test_master (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  parameters jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, category)
);

GRANT SELECT ON public.lab_test_master TO authenticated;
GRANT ALL ON public.lab_test_master TO service_role;
ALTER TABLE public.lab_test_master ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read master tests"
  ON public.lab_test_master FOR SELECT TO authenticated USING (is_active = true);
CREATE POLICY "Super admins manage master tests"
  ON public.lab_test_master FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER lab_test_master_touch BEFORE UPDATE ON public.lab_test_master
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.hospital_lab_test_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id) ON DELETE CASCADE,
  master_test_id uuid NOT NULL REFERENCES public.lab_test_master(id) ON DELETE CASCADE,
  price numeric,
  is_favorite boolean NOT NULL DEFAULT false,
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hospital_id, master_test_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.hospital_lab_test_overrides TO authenticated;
GRANT ALL ON public.hospital_lab_test_overrides TO service_role;
ALTER TABLE public.hospital_lab_test_overrides ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Hospital users manage their own test overrides"
  ON public.hospital_lab_test_overrides FOR ALL TO authenticated
  USING (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (hospital_id = public.get_user_hospital_id(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER hospital_lab_test_overrides_set_hospital BEFORE INSERT ON public.hospital_lab_test_overrides
  FOR EACH ROW EXECUTE FUNCTION public.auto_set_hospital_id();
CREATE TRIGGER hospital_lab_test_overrides_touch BEFORE UPDATE ON public.hospital_lab_test_overrides
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.lab_test_master (name, category, price, parameters) VALUES
('Complete Blood Count (CBC)','Blood',350,'[{"name":"Hemoglobin","unit":"g/dL","ranges":[{"sex":"male","min_age":null,"max_age":null,"normal_range":"13-17"},{"sex":"female","min_age":null,"max_age":null,"normal_range":"12-15"}]},{"name":"WBC","unit":"cells/mcL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"4500-11000"}]},{"name":"Platelets","unit":"lakh/mcL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"1.5-4.0"}]},{"name":"RBC","unit":"million/mcL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"4.5-5.5"}]}]'::jsonb),
('Blood Sugar (Fasting)','Blood',100,'[{"name":"Glucose (Fasting)","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"70-100"}]}]'::jsonb),
('Blood Sugar (PP)','Blood',100,'[{"name":"Glucose (Post Prandial)","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 140"}]}]'::jsonb),
('HbA1c','Blood',450,'[{"name":"HbA1c","unit":"%","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 5.7"}]}]'::jsonb),
('Lipid Profile','Blood',500,'[{"name":"Total Cholesterol","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 200"}]},{"name":"HDL","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"40-60"}]},{"name":"LDL","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 100"}]},{"name":"Triglycerides","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 150"}]}]'::jsonb),
('Liver Function Test (LFT)','Blood',600,'[{"name":"SGOT (AST)","unit":"U/L","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"8-45"}]},{"name":"SGPT (ALT)","unit":"U/L","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"7-56"}]},{"name":"Bilirubin (Total)","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"0.1-1.2"}]},{"name":"Albumin","unit":"g/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"3.5-5.0"}]}]'::jsonb),
('Kidney Function Test (KFT)','Blood',550,'[{"name":"Creatinine","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"0.7-1.3"}]},{"name":"Blood Urea","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"7-20"}]},{"name":"Uric Acid","unit":"mg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"3.5-7.2"}]}]'::jsonb),
('Thyroid Profile (T3, T4, TSH)','Blood',700,'[{"name":"T3","unit":"ng/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"80-200"}]},{"name":"T4","unit":"mcg/dL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"5.1-14.1"}]},{"name":"TSH","unit":"mIU/L","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"0.4-4.0"}]}]'::jsonb),
('Serum Electrolytes','Blood',400,'[{"name":"Sodium","unit":"mmol/L","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"135-145"}]},{"name":"Potassium","unit":"mmol/L","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"3.5-5.1"}]},{"name":"Chloride","unit":"mmol/L","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"98-107"}]}]'::jsonb),
('Blood Group & Rh Typing','Blood',150,'[{"name":"Blood Group","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"-"}]},{"name":"Rh Factor","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"-"}]}]'::jsonb),
('ESR','Blood',150,'[{"name":"ESR","unit":"mm/hr","ranges":[{"sex":"male","min_age":null,"max_age":null,"normal_range":"0-15"},{"sex":"female","min_age":null,"max_age":null,"normal_range":"0-20"}]}]'::jsonb),
('Peripheral Smear','Blood',300,'[{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal study"}]}]'::jsonb),
('Urine Routine & Microscopy','Urine',200,'[{"name":"Color","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Pale Yellow"}]},{"name":"pH","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"4.6-8.0"}]},{"name":"Protein","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Nil"}]},{"name":"Sugar","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Nil"}]},{"name":"Pus Cells","unit":"/HPF","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"0-5"}]}]'::jsonb),
('Urine Culture & Sensitivity','Urine',800,'[{"name":"Culture","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"No Growth"}]},{"name":"Colony Count","unit":"CFU/mL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 10000"}]}]'::jsonb),
('Urine Pregnancy Test','Urine',150,'[{"name":"UPT","unit":"","ranges":[{"sex":"female","min_age":null,"max_age":null,"normal_range":"Negative"}]}]'::jsonb),
('X-Ray Chest (PA)','Radiology',300,'[{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal"}]}]'::jsonb),
('X-Ray Spine','Radiology',400,'[{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal"}]}]'::jsonb),
('USG Abdomen','Radiology',1200,'[{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal study"}]}]'::jsonb),
('USG Pelvis','Radiology',1200,'[{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal study"}]}]'::jsonb),
('CT Brain (Plain)','Radiology',3000,'[{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal"}]}]'::jsonb),
('MRI Brain','Radiology',5000,'[{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal"}]}]'::jsonb),
('ECG','Radiology',250,'[{"name":"Rhythm","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal Sinus"}]},{"name":"Rate","unit":"bpm","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"60-100"}]},{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal"}]}]'::jsonb),
('2D Echo','Radiology',1500,'[{"name":"Ejection Fraction","unit":"%","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"55-70"}]},{"name":"Findings","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Normal"}]}]'::jsonb),
('Widal Test','Serology',250,'[{"name":"S. Typhi O","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 1:80"}]},{"name":"S. Typhi H","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 1:80"}]}]'::jsonb),
('Dengue NS1 Antigen','Serology',600,'[{"name":"NS1 Antigen","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Negative"}]}]'::jsonb),
('Malaria Antigen','Serology',400,'[{"name":"Malaria Antigen","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Negative"}]}]'::jsonb),
('HIV (I & II)','Serology',400,'[{"name":"HIV Antibody","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Non-Reactive"}]}]'::jsonb),
('HBsAg','Serology',350,'[{"name":"HBsAg","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Non-Reactive"}]}]'::jsonb),
('HCV Antibody','Serology',500,'[{"name":"HCV Antibody","unit":"","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"Non-Reactive"}]}]'::jsonb),
('CRP (C-Reactive Protein)','Serology',500,'[{"name":"CRP","unit":"mg/L","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 10"}]}]'::jsonb),
('RA Factor','Serology',450,'[{"name":"RA Factor","unit":"IU/mL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 14"}]}]'::jsonb),
('ASO Titre','Serology',450,'[{"name":"ASO","unit":"IU/mL","ranges":[{"sex":"any","min_age":null,"max_age":null,"normal_range":"< 200"}]}]'::jsonb);
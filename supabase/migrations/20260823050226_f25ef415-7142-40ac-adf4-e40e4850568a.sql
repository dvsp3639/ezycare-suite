CREATE TABLE public.diagnosis_master (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid REFERENCES public.hospitals(id) ON DELETE CASCADE,
  specialty text NOT NULL,
  name text NOT NULL,
  icd_code text,
  icon text NOT NULL DEFAULT '🩺',
  sort_order integer NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX diagnosis_master_unique_name ON public.diagnosis_master (COALESCE(hospital_id, '00000000-0000-0000-0000-000000000000'::uuid), specialty, lower(name));
CREATE INDEX diagnosis_master_specialty_idx ON public.diagnosis_master (specialty);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.diagnosis_master TO authenticated;
GRANT ALL ON public.diagnosis_master TO service_role;

ALTER TABLE public.diagnosis_master ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can view global and own hospital diagnoses"
ON public.diagnosis_master FOR SELECT TO authenticated
USING (hospital_id IS NULL OR hospital_id = public.get_user_hospital_id(auth.uid()));

CREATE POLICY "Admins manage own hospital diagnoses"
ON public.diagnosis_master FOR ALL TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR (hospital_id = public.get_user_hospital_id(auth.uid()) AND public.has_role(auth.uid(), 'hospital_admin'))
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin')
  OR (hospital_id = public.get_user_hospital_id(auth.uid()) AND public.has_role(auth.uid(), 'hospital_admin'))
);

CREATE TRIGGER diagnosis_master_updated_at
BEFORE UPDATE ON public.diagnosis_master
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.diagnosis_master (specialty, name, icon, sort_order) VALUES
('General Medicine','Viral Fever','🌡️',1),
('General Medicine','Upper Respiratory Tract Infection','🤧',2),
('General Medicine','Acute Gastroenteritis','🍽️',3),
('General Medicine','Hypertension','💓',4),
('General Medicine','Anemia','🩸',5),
('General Medicine','Dengue Fever','🦟',6),
('General Medicine','Typhoid Fever','🌡️',7),
('General Medicine','Urinary Tract Infection','🚻',8),
('General Medicine','Migraine','🤕',9),
('General Medicine','Allergic Rhinitis','🤧',10),
('General Medicine','Vitamin D Deficiency','☀️',11),
('General Medicine','Hypothyroidism','🦋',12),
('Cardiology','Essential Hypertension','💓',1),
('Cardiology','Ischemic Heart Disease','❤️',2),
('Cardiology','Acute Coronary Syndrome','🚨',3),
('Cardiology','Congestive Heart Failure','💔',4),
('Cardiology','Atrial Fibrillation','📈',5),
('Cardiology','Dyslipidemia','🧈',6),
('Cardiology','Angina Pectoris','❤️',7),
('Cardiology','Rheumatic Heart Disease','🫀',8),
('Cardiology','Cardiomyopathy','🫀',9),
('Diabetes & Endocrinology','Type 2 Diabetes Mellitus','🩸',1),
('Diabetes & Endocrinology','Type 1 Diabetes Mellitus','💉',2),
('Diabetes & Endocrinology','Prediabetes','⚠️',3),
('Diabetes & Endocrinology','Diabetic Neuropathy','🦶',4),
('Diabetes & Endocrinology','Diabetic Nephropathy','🫘',5),
('Diabetes & Endocrinology','Diabetic Retinopathy','👁️',6),
('Diabetes & Endocrinology','Hypothyroidism','🦋',7),
('Diabetes & Endocrinology','Hyperthyroidism','🦋',8),
('Diabetes & Endocrinology','Obesity','⚖️',9),
('Diabetes & Endocrinology','PCOS','🧬',10),
('Pediatrics','Acute Otitis Media','👂',1),
('Pediatrics','Bronchiolitis','🫁',2),
('Pediatrics','Acute Diarrheal Disease','💧',3),
('Pediatrics','Febrile Seizure','⚡',4),
('Pediatrics','Neonatal Jaundice','🌞',5),
('Pediatrics','Protein Energy Malnutrition','🍚',6),
('Pediatrics','Hand Foot and Mouth Disease','✋',7),
('Pediatrics','Worm Infestation','🪱',8),
('Orthopedics','Osteoarthritis Knee','🦵',1),
('Orthopedics','Low Back Ache','🔙',2),
('Orthopedics','Lumbar Disc Prolapse','🦴',3),
('Orthopedics','Frozen Shoulder','💪',4),
('Orthopedics','Fracture','🦴',5),
('Orthopedics','Cervical Spondylosis','🧍',6),
('Orthopedics','Plantar Fasciitis','🦶',7),
('Orthopedics','Rheumatoid Arthritis','🖐️',8),
('Orthopedics','Gout','🦶',9),
('Dermatology','Atopic Dermatitis','🧴',1),
('Dermatology','Acne Vulgaris','🧑',2),
('Dermatology','Tinea Corporis','🍄',3),
('Dermatology','Psoriasis','🩹',4),
('Dermatology','Urticaria','🐝',5),
('Dermatology','Scabies','🐛',6),
('Dermatology','Contact Dermatitis','🧪',7),
('Dermatology','Alopecia Areata','💇',8),
('ENT','Acute Tonsillitis','🗣️',1),
('ENT','Chronic Sinusitis','👃',2),
('ENT','Otitis Externa','👂',3),
('ENT','Deviated Nasal Septum','👃',4),
('ENT','Allergic Rhinitis','🤧',5),
('ENT','Vertigo (BPPV)','🌀',6),
('ENT','Hearing Loss','🦻',7),
('Ophthalmology','Cataract','👁️',1),
('Ophthalmology','Conjunctivitis','👁️',2),
('Ophthalmology','Refractive Error','👓',3),
('Ophthalmology','Glaucoma','👁️',4),
('Ophthalmology','Dry Eye Disease','💧',5),
('Ophthalmology','Diabetic Retinopathy','👁️',6),
('Gynecology','Abnormal Uterine Bleeding','🩸',1),
('Gynecology','PCOS','🧬',2),
('Gynecology','Antenatal Care - Normal Pregnancy','🤰',3),
('Gynecology','Pelvic Inflammatory Disease','⚕️',4),
('Gynecology','Uterine Fibroid','🔬',5),
('Gynecology','Menopausal Syndrome','🌸',6),
('Gynecology','Infertility','🍼',7),
('Neurology','Migraine','🤕',1),
('Neurology','Tension Headache','🤯',2),
('Neurology','Epilepsy','⚡',3),
('Neurology','Cerebrovascular Accident','🧠',4),
('Neurology','Peripheral Neuropathy','🦵',5),
('Neurology','Parkinson Disease','🧠',6),
('Neurology','Bell Palsy','😐',7),
('Gastroenterology','Gastroesophageal Reflux Disease','🔥',1),
('Gastroenterology','Peptic Ulcer Disease','🫃',2),
('Gastroenterology','Irritable Bowel Syndrome','🌀',3),
('Gastroenterology','Acute Hepatitis','🫀',4),
('Gastroenterology','Fatty Liver Disease','🫐',5),
('Gastroenterology','Hemorrhoids','🪑',6),
('Gastroenterology','Chronic Constipation','🚽',7),
('Pulmonology','Bronchial Asthma','🫁',1),
('Pulmonology','COPD','🚬',2),
('Pulmonology','Community Acquired Pneumonia','🫁',3),
('Pulmonology','Pulmonary Tuberculosis','🦠',4),
('Pulmonology','Acute Bronchitis','🤧',5),
('Pulmonology','Obstructive Sleep Apnea','😴',6),
('Psychiatry','Major Depressive Disorder','😔',1),
('Psychiatry','Generalized Anxiety Disorder','😰',2),
('Psychiatry','Insomnia','🌙',3),
('Psychiatry','Bipolar Affective Disorder','🎭',4),
('Psychiatry','Alcohol Use Disorder','🍺',5),
('Psychiatry','Somatoform Disorder','🩺',6),
('Urology','Renal Calculus','🪨',1),
('Urology','Benign Prostatic Hyperplasia','🚻',2),
('Urology','Urinary Tract Infection','🚻',3),
('Urology','Erectile Dysfunction','⚕️',4),
('Urology','Hydrocele','⚕️',5),
('Nephrology','Chronic Kidney Disease','🫘',1),
('Nephrology','Acute Kidney Injury','🚨',2),
('Nephrology','Nephrotic Syndrome','💧',3),
('Nephrology','Diabetic Nephropathy','🩸',4),
('Dentistry','Dental Caries','🦷',1),
('Dentistry','Chronic Gingivitis','🦷',2),
('Dentistry','Periodontitis','🦷',3),
('Dentistry','Impacted Third Molar','🦷',4),
('Dentistry','Pulpitis','🦷',5);
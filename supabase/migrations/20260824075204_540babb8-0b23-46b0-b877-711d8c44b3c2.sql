ALTER TABLE public.nurse_notes
  ADD COLUMN IF NOT EXISTS respiratory_rate text DEFAULT '',
  ADD COLUMN IF NOT EXISTS pain_score integer,
  ADD COLUMN IF NOT EXISTS oxygen_support text DEFAULT '',
  ADD COLUMN IF NOT EXISTS care_provided text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS care_details text DEFAULT '',
  ADD COLUMN IF NOT EXISTS doctor_notified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notification_reason text DEFAULT '',
  ADD COLUMN IF NOT EXISTS notification_time text DEFAULT '',
  ADD COLUMN IF NOT EXISTS notified_doctor text DEFAULT '',
  ADD COLUMN IF NOT EXISTS doctor_instructions text DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS parent_note_id uuid REFERENCES public.nurse_notes(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_nurse_notes_admission_created ON public.nurse_notes(admission_id, created_at DESC);

-- Nursing documentation is append-only: notes can be created and read, never edited or removed.
DROP POLICY IF EXISTS hospital_access_nurse_notes ON public.nurse_notes;
DROP POLICY IF EXISTS super_admin_nurse_notes ON public.nurse_notes;

CREATE POLICY nurse_notes_select ON public.nurse_notes FOR SELECT TO authenticated
  USING (hospital_id = get_user_hospital_id(auth.uid()) OR has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY nurse_notes_insert ON public.nurse_notes FOR INSERT TO authenticated
  WITH CHECK (hospital_id = get_user_hospital_id(auth.uid()) OR has_role(auth.uid(), 'super_admin'::app_role));

GRANT SELECT, INSERT ON public.nurse_notes TO authenticated;
GRANT ALL ON public.nurse_notes TO service_role;
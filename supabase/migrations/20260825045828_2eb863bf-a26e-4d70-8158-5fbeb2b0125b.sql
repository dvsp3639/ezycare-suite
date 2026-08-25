CREATE TABLE public.external_practitioners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  full_name text NOT NULL,
  qualification text,
  registration_no text,
  mobile text,
  organization text,
  notes text,
  role_tag text NOT NULL DEFAULT 'Anaesthetist',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.external_practitioners TO authenticated;
GRANT ALL ON public.external_practitioners TO service_role;

ALTER TABLE public.external_practitioners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "external_practitioners_select" ON public.external_practitioners
  FOR SELECT TO authenticated
  USING ((hospital_id = public.get_user_hospital_id(auth.uid())) OR public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "external_practitioners_insert" ON public.external_practitioners
  FOR INSERT TO authenticated
  WITH CHECK ((hospital_id = public.get_user_hospital_id(auth.uid())) OR public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "external_practitioners_update" ON public.external_practitioners
  FOR UPDATE TO authenticated
  USING ((hospital_id = public.get_user_hospital_id(auth.uid())) OR public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK ((hospital_id = public.get_user_hospital_id(auth.uid())) OR public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE UNIQUE INDEX external_practitioners_unique_idx
  ON public.external_practitioners (hospital_id, lower(full_name), coalesce(mobile, ''), role_tag);

CREATE INDEX external_practitioners_hospital_idx
  ON public.external_practitioners (hospital_id, role_tag, is_active);

CREATE TRIGGER external_practitioners_set_hospital
  BEFORE INSERT ON public.external_practitioners
  FOR EACH ROW EXECUTE FUNCTION public.auto_set_hospital_id();

CREATE TRIGGER external_practitioners_set_updated_at
  BEFORE UPDATE ON public.external_practitioners
  FOR EACH ROW EXECUTE FUNCTION public.auto_update_timestamp();
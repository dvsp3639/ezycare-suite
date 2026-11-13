DROP POLICY IF EXISTS "Authenticated users can read chronic conditions" ON public.chronic_conditions;
CREATE POLICY "Hospital members can read chronic conditions" ON public.chronic_conditions
FOR SELECT TO authenticated
USING (public.get_user_hospital_id(auth.uid()) IS NOT NULL OR public.has_role(auth.uid(), 'super_admin'));
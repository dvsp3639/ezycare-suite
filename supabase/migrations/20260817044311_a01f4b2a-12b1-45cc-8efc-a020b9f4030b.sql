
CREATE OR REPLACE FUNCTION public.get_user_hospital_id(_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _count int;
  _hospital uuid;
BEGIN
  SELECT count(*) INTO _count
  FROM (
    SELECT DISTINCT hospital_id
    FROM public.user_roles
    WHERE user_id = _user_id AND hospital_id IS NOT NULL
  ) s;

  IF _count <> 1 THEN
    -- 0 hospitals, or roles in multiple hospitals: fail closed without raising,
    -- an explicit active hospital must be selected instead.
    RETURN NULL;
  END IF;

  SELECT hospital_id INTO _hospital
  FROM public.user_roles
  WHERE user_id = _user_id AND hospital_id IS NOT NULL
  LIMIT 1;

  RETURN _hospital;
END;
$function$;

DROP POLICY IF EXISTS "Hospital members can update their profile" ON public.hospital_profiles;
DROP POLICY IF EXISTS "Hospital members can delete their profile" ON public.hospital_profiles;
DROP POLICY IF EXISTS "Hospital members can insert their profile" ON public.hospital_profiles;

CREATE POLICY "Hospital admins can insert their profile"
ON public.hospital_profiles FOR INSERT TO authenticated
WITH CHECK (
  hospital_id = public.get_user_hospital_id(auth.uid())
  AND (public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin'))
);

CREATE POLICY "Hospital admins can update their profile"
ON public.hospital_profiles FOR UPDATE TO authenticated
USING (
  hospital_id = public.get_user_hospital_id(auth.uid())
  AND (public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin'))
)
WITH CHECK (
  hospital_id = public.get_user_hospital_id(auth.uid())
  AND (public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin'))
);

CREATE POLICY "Hospital admins can delete their profile"
ON public.hospital_profiles FOR DELETE TO authenticated
USING (
  hospital_id = public.get_user_hospital_id(auth.uid())
  AND (public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin'))
);

-- Users & Roles remediation: tenant-scoped module permissions, audited user lifecycle functions,
-- non-destructive membership revocation. Rollback: drizzle/rollback/0020_users_roles_remediation_rollback.sql

CREATE OR REPLACE FUNCTION public.uam_is_hospital_admin(_user_id uuid, _hospital_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND _hospital_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND hospital_id = _hospital_id AND role = 'hospital_admin')
$$;
REVOKE ALL ON FUNCTION public.uam_is_hospital_admin(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.uam_is_hospital_admin(uuid, uuid) TO authenticated, service_role;

-- Append-only audit
CREATE TABLE public.user_access_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid,
  actor_id uuid,
  target_user_id uuid,
  target_role_id uuid,
  action text NOT NULL,
  previous_value jsonb,
  new_value jsonb,
  result text NOT NULL CHECK (result IN ('success','denied','failed')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.user_access_audit TO authenticated;
GRANT ALL ON public.user_access_audit TO service_role;
ALTER TABLE public.user_access_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_access_audit_admin_read ON public.user_access_audit FOR SELECT TO authenticated
  USING (public.uam_is_hospital_admin(auth.uid(), hospital_id) OR public.has_role(auth.uid(), 'super_admin'));
CREATE INDEX user_access_audit_hospital_idx ON public.user_access_audit(hospital_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.uam_audit_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'User access audit records are append-only'; END $$;
CREATE TRIGGER user_access_audit_immutable BEFORE UPDATE OR DELETE ON public.user_access_audit
  FOR EACH ROW EXECUTE FUNCTION public.uam_audit_immutable();

-- Revoked memberships (kept, never deleted)
CREATE TABLE public.user_membership_revocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hospitals(id),
  user_id uuid NOT NULL,
  role public.app_role NOT NULL,
  original_role_id uuid NOT NULL,
  module_ids text[] NOT NULL DEFAULT '{}',
  reason text,
  deactivated_by uuid NOT NULL,
  deactivated_at timestamptz NOT NULL DEFAULT now(),
  reactivated_by uuid,
  reactivated_at timestamptz,
  reactivated_role_id uuid
);
GRANT SELECT ON public.user_membership_revocations TO authenticated;
GRANT ALL ON public.user_membership_revocations TO service_role;
ALTER TABLE public.user_membership_revocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_membership_revocations_admin_read ON public.user_membership_revocations FOR SELECT TO authenticated
  USING (public.uam_is_hospital_admin(auth.uid(), hospital_id) OR public.has_role(auth.uid(), 'super_admin'));
CREATE UNIQUE INDEX user_membership_revocations_open_uq ON public.user_membership_revocations(user_id, hospital_id) WHERE reactivated_at IS NULL;

CREATE OR REPLACE FUNCTION public.uam_revocation_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Membership revocation history cannot be deleted'; END IF;
  IF OLD.reactivated_at IS NOT NULL OR NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id OR NEW.hospital_id <> OLD.hospital_id
     OR NEW.role <> OLD.role OR NEW.original_role_id <> OLD.original_role_id OR NEW.module_ids <> OLD.module_ids
     OR NEW.deactivated_by <> OLD.deactivated_by OR NEW.deactivated_at <> OLD.deactivated_at OR NEW.reason IS DISTINCT FROM OLD.reason THEN
    RAISE EXCEPTION 'Membership revocation history is immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER user_membership_revocations_guard BEFORE UPDATE OR DELETE ON public.user_membership_revocations
  FOR EACH ROW EXECUTE FUNCTION public.uam_revocation_guard();

-- Module permissions: tenant-scoped reads, no direct client writes (UR-01, UR-02, UR-15)
DROP POLICY IF EXISTS hospital_access_user_module_permissions ON public.user_module_permissions;
DROP POLICY IF EXISTS user_module_permissions_admin_insert ON public.user_module_permissions;
DROP POLICY IF EXISTS user_module_permissions_admin_update ON public.user_module_permissions;
DROP POLICY IF EXISTS user_module_permissions_admin_delete ON public.user_module_permissions;
CREATE POLICY user_module_permissions_hospital_admin_read ON public.user_module_permissions FOR SELECT TO authenticated
  USING (public.uam_is_hospital_admin(auth.uid(), hospital_id));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.user_module_permissions FROM authenticated, anon;
ALTER TABLE public.user_module_permissions ADD CONSTRAINT user_module_permissions_user_hospital_module_key UNIQUE (user_id, hospital_id, module_id);
ALTER TABLE public.user_module_permissions DROP CONSTRAINT IF EXISTS user_module_permissions_user_id_module_id_key;

-- Helpers
CREATE OR REPLACE FUNCTION public.uam_valid_modules(_modules text[]) RETURNS text[] LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE _allowed text[] := ARRAY['patient-registration','clinic-management','day-care','ipd','accounts','insurance','diagnostics','inventory','pharmacy','staff-payroll','follow-up-care'];
  _m text; _out text[] := '{}';
BEGIN
  FOREACH _m IN ARRAY coalesce(_modules, '{}') LOOP
    IF NOT (_m = ANY(_allowed)) THEN RAISE EXCEPTION 'Invalid module: %', _m; END IF;
    IF NOT (_m = ANY(_out)) THEN _out := _out || _m; END IF;
  END LOOP;
  RETURN _out;
END $$;

CREATE OR REPLACE FUNCTION public.uam_manageable(_role text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT _role IN ('doctor','nurse','lab_technician','pharmacist','receptionist','staff')
$$;

CREATE OR REPLACE FUNCTION public.uam_require_admin(_hospital_id uuid, _action text, _target_user uuid DEFAULT NULL, _target_role uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.uam_is_hospital_admin(auth.uid(), _hospital_id) THEN
    RAISE EXCEPTION 'Access denied: hospital administrator role required for this hospital';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.uam_require_admin(uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Failed/denied privileged attempts are logged by the caller (the edge function) after a rejected call.
CREATE OR REPLACE FUNCTION public.log_user_access_attempt(_hospital_id uuid, _action text, _target_role_id uuid, _result text, _detail text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF _result NOT IN ('denied','failed') THEN RAISE EXCEPTION 'Invalid result'; END IF;
  INSERT INTO public.user_access_audit(hospital_id, actor_id, target_role_id, action, result, detail)
  VALUES (_hospital_id, auth.uid(), _target_role_id, left(coalesce(_action,'unknown'),60), _result, left(_detail, 500));
END $$;

CREATE OR REPLACE FUNCTION public.hospital_user_directory(_hospital_id uuid)
RETURNS TABLE(id uuid, user_id uuid, role text, hospital_id uuid, email text, full_name text, phone text, status text, module_ids text[], deactivated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.uam_require_admin(_hospital_id, 'list');
  RETURN QUERY
    SELECT ur.id, ur.user_id, ur.role::text, ur.hospital_id, u.email::text, p.full_name, p.phone, 'active'::text,
      coalesce((SELECT array_agg(m.module_id ORDER BY m.module_id) FROM public.user_module_permissions m WHERE m.user_id = ur.user_id AND m.hospital_id = ur.hospital_id), '{}'),
      NULL::timestamptz
    FROM public.user_roles ur LEFT JOIN auth.users u ON u.id = ur.user_id LEFT JOIN public.profiles p ON p.user_id = ur.user_id
    WHERE ur.hospital_id = _hospital_id AND public.uam_manageable(ur.role::text)
    UNION ALL
    SELECT r.id, r.user_id, r.role::text, r.hospital_id, u.email::text, p.full_name, p.phone, 'deactivated'::text, r.module_ids, r.deactivated_at
    FROM public.user_membership_revocations r LEFT JOIN auth.users u ON u.id = r.user_id LEFT JOIN public.profiles p ON p.user_id = r.user_id
    WHERE r.hospital_id = _hospital_id AND r.reactivated_at IS NULL;
END $$;

CREATE OR REPLACE FUNCTION public.provision_hospital_user(_hospital_id uuid, _user_id uuid, _role text, _full_name text, _phone text, _modules text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _role_id uuid; _mods text[];
BEGIN
  PERFORM public.uam_require_admin(_hospital_id, 'provision');
  IF NOT public.uam_manageable(_role) THEN RAISE EXCEPTION 'Invalid role for hospital administrator: %', _role; END IF;
  _mods := public.uam_valid_modules(_modules);
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = _user_id AND created_at > now() - interval '15 minutes') THEN
    RAISE EXCEPTION 'Only a newly created login can be provisioned';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
     OR EXISTS (SELECT 1 FROM public.user_membership_revocations WHERE user_id = _user_id) THEN
    RAISE EXCEPTION 'This login already belongs to a hospital';
  END IF;
  INSERT INTO public.user_roles(user_id, role, hospital_id) VALUES (_user_id, _role::public.app_role, _hospital_id) RETURNING id INTO _role_id;
  UPDATE public.profiles SET full_name = coalesce(nullif(trim(_full_name), ''), full_name), phone = nullif(trim(_phone), '') WHERE user_id = _user_id;
  INSERT INTO public.user_module_permissions(user_id, hospital_id, module_id) SELECT _user_id, _hospital_id, unnest(_mods);
  INSERT INTO public.user_access_audit(hospital_id, actor_id, target_user_id, target_role_id, action, new_value, result)
  VALUES (_hospital_id, auth.uid(), _user_id, _role_id, 'create_user', jsonb_build_object('role', _role, 'modules', _mods, 'full_name', _full_name, 'phone', _phone), 'success');
  RETURN _role_id;
END $$;

CREATE OR REPLACE FUNCTION public.update_hospital_user(_role_id uuid, _expected_role text, _role text, _full_name text, _phone text, _modules text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.user_roles%ROWTYPE; _old_mods text[]; _mods text[]; _p public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO _r FROM public.user_roles WHERE id = _role_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'User role not found'; END IF;
  PERFORM public.uam_require_admin(_r.hospital_id, 'update');
  IF _r.user_id = auth.uid() THEN RAISE EXCEPTION 'Access denied: you cannot change your own access'; END IF;
  IF NOT public.uam_manageable(_r.role::text) THEN RAISE EXCEPTION 'Access denied: this account cannot be managed here'; END IF;
  IF _expected_role IS NOT NULL AND _r.role::text <> _expected_role THEN RAISE EXCEPTION 'This user was changed by someone else. Reload and try again.'; END IF;
  IF _role IS NOT NULL AND NOT public.uam_manageable(_role) THEN RAISE EXCEPTION 'Invalid role for hospital administrator: %', _role; END IF;
  SELECT * INTO _p FROM public.profiles WHERE user_id = _r.user_id;
  SELECT coalesce(array_agg(module_id ORDER BY module_id), '{}') INTO _old_mods FROM public.user_module_permissions WHERE user_id = _r.user_id AND hospital_id = _r.hospital_id;
  IF _role IS NOT NULL AND _role <> _r.role::text THEN
    UPDATE public.user_roles SET role = _role::public.app_role WHERE id = _role_id;
  END IF;
  IF _full_name IS NOT NULL OR _phone IS NOT NULL THEN
    UPDATE public.profiles SET full_name = coalesce(nullif(trim(_full_name), ''), full_name), phone = CASE WHEN _phone IS NULL THEN phone ELSE nullif(trim(_phone), '') END WHERE user_id = _r.user_id;
  END IF;
  IF _modules IS NOT NULL THEN
    _mods := public.uam_valid_modules(_modules);
    DELETE FROM public.user_module_permissions WHERE user_id = _r.user_id AND hospital_id = _r.hospital_id AND NOT (module_id = ANY(_mods));
    INSERT INTO public.user_module_permissions(user_id, hospital_id, module_id) SELECT _r.user_id, _r.hospital_id, unnest(_mods)
      ON CONFLICT (user_id, hospital_id, module_id) DO NOTHING;
  END IF;
  INSERT INTO public.user_access_audit(hospital_id, actor_id, target_user_id, target_role_id, action, previous_value, new_value, result)
  VALUES (_r.hospital_id, auth.uid(), _r.user_id, _role_id, 'update_user',
    jsonb_build_object('role', _r.role, 'modules', _old_mods, 'full_name', _p.full_name, 'phone', _p.phone),
    jsonb_build_object('role', coalesce(_role, _r.role::text), 'modules', coalesce(_mods, _old_mods), 'full_name', coalesce(_full_name, _p.full_name), 'phone', coalesce(_phone, _p.phone)), 'success');
END $$;

-- Authorizes a credential action (password reset) and returns the target login; caller logs the outcome.
CREATE OR REPLACE FUNCTION public.authorize_hospital_user_action(_role_id uuid, _action text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.user_roles%ROWTYPE;
BEGIN
  IF _action NOT IN ('reset_password') THEN RAISE EXCEPTION 'Invalid action'; END IF;
  SELECT * INTO _r FROM public.user_roles WHERE id = _role_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'User role not found'; END IF;
  PERFORM public.uam_require_admin(_r.hospital_id, _action);
  IF _r.user_id = auth.uid() OR NOT public.uam_manageable(_r.role::text) THEN RAISE EXCEPTION 'Access denied: this account cannot be managed here'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _r.user_id AND hospital_id IS DISTINCT FROM _r.hospital_id) THEN
    RAISE EXCEPTION 'Access denied: this login also belongs to another hospital';
  END IF;
  RETURN _r.user_id;
END $$;

CREATE OR REPLACE FUNCTION public.record_hospital_user_action(_role_id uuid, _action text, _result text, _detail text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.user_roles%ROWTYPE;
BEGIN
  SELECT * INTO _r FROM public.user_roles WHERE id = _role_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'User role not found'; END IF;
  PERFORM public.uam_require_admin(_r.hospital_id, _action);
  IF _action NOT IN ('reset_password') OR _result NOT IN ('success','failed') THEN RAISE EXCEPTION 'Invalid action'; END IF;
  INSERT INTO public.user_access_audit(hospital_id, actor_id, target_user_id, target_role_id, action, result, detail)
  VALUES (_r.hospital_id, auth.uid(), _r.user_id, _role_id, _action, _result, left(_detail, 500));
END $$;

-- Deactivation revokes only this hospital's membership; the login, profile and all clinical/financial history stay.
CREATE OR REPLACE FUNCTION public.deactivate_hospital_user(_role_id uuid, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.user_roles%ROWTYPE; _mods text[]; _rev uuid; _remaining int;
BEGIN
  SELECT * INTO _r FROM public.user_roles WHERE id = _role_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'User role not found'; END IF;
  PERFORM public.uam_require_admin(_r.hospital_id, 'deactivate');
  IF _r.user_id = auth.uid() THEN RAISE EXCEPTION 'Access denied: you cannot deactivate yourself'; END IF;
  IF NOT public.uam_manageable(_r.role::text) THEN RAISE EXCEPTION 'Access denied: this account cannot be managed here'; END IF;
  IF length(coalesce(trim(_reason), '')) < 3 THEN RAISE EXCEPTION 'A reason is required'; END IF;
  SELECT coalesce(array_agg(module_id ORDER BY module_id), '{}') INTO _mods FROM public.user_module_permissions WHERE user_id = _r.user_id AND hospital_id = _r.hospital_id;
  INSERT INTO public.user_membership_revocations(hospital_id, user_id, role, original_role_id, module_ids, reason, deactivated_by)
  VALUES (_r.hospital_id, _r.user_id, _r.role, _r.id, _mods, trim(_reason), auth.uid()) RETURNING id INTO _rev;
  DELETE FROM public.user_module_permissions WHERE user_id = _r.user_id AND hospital_id = _r.hospital_id;
  DELETE FROM public.user_roles WHERE id = _role_id;
  SELECT count(*) INTO _remaining FROM public.user_roles WHERE user_id = _r.user_id;
  INSERT INTO public.user_access_audit(hospital_id, actor_id, target_user_id, target_role_id, action, previous_value, new_value, result, detail)
  VALUES (_r.hospital_id, auth.uid(), _r.user_id, _role_id, 'deactivate_user', jsonb_build_object('role', _r.role, 'modules', _mods),
    jsonb_build_object('revocation_id', _rev, 'remaining_memberships', _remaining), 'success', trim(_reason));
  RETURN jsonb_build_object('user_id', _r.user_id, 'revocation_id', _rev, 'remaining_memberships', _remaining);
END $$;

CREATE OR REPLACE FUNCTION public.reactivate_hospital_user(_revocation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v public.user_membership_revocations%ROWTYPE; _role_id uuid;
BEGIN
  SELECT * INTO _v FROM public.user_membership_revocations WHERE id = _revocation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deactivated user not found'; END IF;
  PERFORM public.uam_require_admin(_v.hospital_id, 'reactivate');
  IF _v.reactivated_at IS NOT NULL THEN RAISE EXCEPTION 'This user was already reactivated'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _v.user_id AND hospital_id IS DISTINCT FROM _v.hospital_id) THEN
    RAISE EXCEPTION 'This login now belongs to another hospital';
  END IF;
  INSERT INTO public.user_roles(user_id, role, hospital_id) VALUES (_v.user_id, _v.role, _v.hospital_id) RETURNING id INTO _role_id;
  INSERT INTO public.user_module_permissions(user_id, hospital_id, module_id) SELECT _v.user_id, _v.hospital_id, unnest(_v.module_ids);
  UPDATE public.user_membership_revocations SET reactivated_by = auth.uid(), reactivated_at = now(), reactivated_role_id = _role_id WHERE id = _revocation_id;
  INSERT INTO public.user_access_audit(hospital_id, actor_id, target_user_id, target_role_id, action, previous_value, new_value, result)
  VALUES (_v.hospital_id, auth.uid(), _v.user_id, _role_id, 'reactivate_user', jsonb_build_object('revocation_id', _revocation_id),
    jsonb_build_object('role', _v.role, 'modules', _v.module_ids), 'success');
  RETURN jsonb_build_object('user_id', _v.user_id, 'role_id', _role_id);
END $$;

REVOKE ALL ON FUNCTION public.log_user_access_attempt(uuid, text, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.hospital_user_directory(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.provision_hospital_user(uuid, uuid, text, text, text, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_hospital_user(uuid, text, text, text, text, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.authorize_hospital_user_action(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_hospital_user_action(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.deactivate_hospital_user(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reactivate_hospital_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_user_access_attempt(uuid, text, uuid, text, text), public.hospital_user_directory(uuid),
  public.provision_hospital_user(uuid, uuid, text, text, text, text[]), public.update_hospital_user(uuid, text, text, text, text, text[]),
  public.authorize_hospital_user_action(uuid, text), public.record_hospital_user_action(uuid, text, text, text),
  public.deactivate_hospital_user(uuid, text), public.reactivate_hospital_user(uuid) TO authenticated;
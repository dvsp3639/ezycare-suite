-- ============ CENTRAL NOTIFICATION & APPROVAL ENGINE ============
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  level text NOT NULL DEFAULT 'notification',
  priority text NOT NULL DEFAULT 'normal',
  module text NOT NULL,
  event_type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL DEFAULT '',
  record_type text,
  record_id uuid,
  route text,
  target_roles text[] NOT NULL DEFAULT '{}',
  target_user_id uuid,
  status text NOT NULL DEFAULT 'none',
  requested_by uuid,
  requested_by_name text NOT NULL DEFAULT '',
  resolved_by uuid,
  resolved_by_name text NOT NULL DEFAULT '',
  resolved_at timestamptz,
  resolution_note text NOT NULL DEFAULT '',
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_uidx ON public.notifications (hospital_id, dedupe_key);
CREATE INDEX IF NOT EXISTS notifications_hospital_created_idx ON public.notifications (hospital_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_reads (
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.notification_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  action text NOT NULL,
  actor_id uuid,
  actor_name text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
GRANT SELECT, INSERT, DELETE ON public.notification_reads TO authenticated;
GRANT ALL ON public.notification_reads TO service_role;
GRANT SELECT ON public.notification_audit TO authenticated;
GRANT ALL ON public.notification_audit TO service_role;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "notifications_select_targeted" ON public.notifications
FOR SELECT TO authenticated
USING (
  hospital_id = public.get_user_hospital_id(auth.uid())
  AND (
    public.has_role(auth.uid(), 'hospital_admin')
    OR public.has_role(auth.uid(), 'super_admin')
    OR target_user_id = auth.uid()
    OR cardinality(target_roles) = 0
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role::text = ANY (target_roles)
    )
  )
);

CREATE POLICY "notification_reads_own" ON public.notification_reads
FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE POLICY "notification_audit_admin_read" ON public.notification_audit
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'hospital_admin') OR public.has_role(auth.uid(), 'super_admin')
);

-- ---------- emit ----------
CREATE OR REPLACE FUNCTION public.notify_emit(
  _hospital_id uuid,
  _module text,
  _event_type text,
  _title text,
  _message text DEFAULT '',
  _level text DEFAULT 'notification',
  _priority text DEFAULT 'normal',
  _record_type text DEFAULT NULL,
  _record_id uuid DEFAULT NULL,
  _route text DEFAULT NULL,
  _target_roles text[] DEFAULT '{}',
  _target_user_id uuid DEFAULT NULL,
  _dedupe_key text DEFAULT NULL,
  _requested_by uuid DEFAULT NULL,
  _requested_by_name text DEFAULT ''
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _key text;
BEGIN
  IF _hospital_id IS NULL THEN RETURN NULL; END IF;
  _key := COALESCE(_dedupe_key, _event_type || ':' || COALESCE(_record_id::text, gen_random_uuid()::text));
  INSERT INTO public.notifications (
    hospital_id, level, priority, module, event_type, title, message,
    record_type, record_id, route, target_roles, target_user_id,
    status, requested_by, requested_by_name, dedupe_key
  ) VALUES (
    _hospital_id, _level, _priority, _module, _event_type, _title, COALESCE(_message,''),
    _record_type, _record_id, _route, COALESCE(_target_roles,'{}'), _target_user_id,
    CASE WHEN _level = 'approval' THEN 'pending' ELSE 'none' END,
    _requested_by, COALESCE(_requested_by_name,''), _key
  )
  ON CONFLICT (hospital_id, dedupe_key) DO NOTHING
  RETURNING id INTO _id;
  RETURN _id;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL; -- notifications must never break business workflows
END;
$$;

REVOKE ALL ON FUNCTION public.notify_emit(uuid,text,text,text,text,text,text,text,uuid,text,text[],uuid,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_emit(uuid,text,text,text,text,text,text,text,uuid,text,text[],uuid,text,uuid,text) TO authenticated, service_role;

-- ---------- mark read ----------
CREATE OR REPLACE FUNCTION public.notification_mark_read(_ids uuid[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 0; END IF;
  INSERT INTO public.notification_reads (notification_id, user_id)
  SELECT n.id, auth.uid() FROM public.notifications n
  WHERE n.id = ANY(_ids) AND n.hospital_id = public.get_user_hospital_id(auth.uid())
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;

REVOKE ALL ON FUNCTION public.notification_mark_read(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_mark_read(uuid[]) TO authenticated, service_role;

-- ---------- approve / reject ----------
CREATE OR REPLACE FUNCTION public.notification_resolve(_id uuid, _approve boolean, _note text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n public.notifications; _actor uuid := auth.uid(); _actor_name text; _res jsonb;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT (public.has_role(_actor,'hospital_admin') OR public.has_role(_actor,'super_admin')) THEN
    RAISE EXCEPTION 'Not authorised to approve this request';
  END IF;

  SELECT * INTO _n FROM public.notifications WHERE id = _id FOR UPDATE;
  IF _n.id IS NULL THEN RAISE EXCEPTION 'Notification not found'; END IF;
  IF _n.level <> 'approval' THEN RAISE EXCEPTION 'This notification does not require approval'; END IF;
  IF _n.status <> 'pending' THEN RAISE EXCEPTION 'Already %', _n.status; END IF;

  SELECT full_name INTO _actor_name FROM public.profiles WHERE user_id = _actor;

  -- delegate to the owning module (never duplicate business logic)
  IF _n.record_type = 'stock_adjustment' AND _n.record_id IS NOT NULL THEN
    _res := public.review_stock_adjustment(_n.record_id, _approve, COALESCE(_note,''));
  END IF;

  UPDATE public.notifications
     SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
         resolved_by = _actor,
         resolved_by_name = COALESCE(_actor_name,''),
         resolved_at = now(),
         resolution_note = COALESCE(_note,'')
   WHERE id = _id;

  INSERT INTO public.notification_audit (notification_id, action, actor_id, actor_name, note)
  VALUES (_id, CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, _actor, COALESCE(_actor_name,''), COALESCE(_note,''));

  RETURN jsonb_build_object('ok', true, 'status', CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, 'module_result', _res);
END;
$$;

REVOKE ALL ON FUNCTION public.notification_resolve(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_resolve(uuid, boolean, text) TO authenticated, service_role;

-- ============ EVENT TRIGGERS ============
CREATE OR REPLACE FUNCTION public.notify_stock_adjustment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_emit(
      NEW.hospital_id, 'inventory', 'stock_adjustment_requested',
      'Stock adjustment needs approval',
      NEW.item_name || ' · ' || NEW.direction || ' ' || NEW.quantity || ' · ' || COALESCE(NEW.reason,''),
      'approval', 'high', 'stock_adjustment', NEW.id, '/inventory',
      ARRAY['hospital_admin'], NULL, 'stock_adj:' || NEW.id::text,
      NEW.requested_by, NEW.requested_by_name
    );
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'Pending' THEN
    UPDATE public.notifications
       SET status = lower(NEW.status), resolved_by = NEW.reviewed_by,
           resolved_by_name = COALESCE(NEW.reviewed_by_name,''), resolved_at = COALESCE(NEW.reviewed_at, now()),
           resolution_note = COALESCE(NEW.review_notes,'')
     WHERE hospital_id = NEW.hospital_id AND dedupe_key = 'stock_adj:' || NEW.id::text AND status = 'pending';
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_stock_adjustment ON public.stock_adjustments;
CREATE TRIGGER trg_notify_stock_adjustment
AFTER INSERT OR UPDATE ON public.stock_adjustments
FOR EACH ROW EXECUTE FUNCTION public.notify_stock_adjustment();

CREATE OR REPLACE FUNCTION public.notify_low_medicine_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.min_stock IS NOT NULL AND NEW.stock IS NOT NULL
     AND NEW.stock <= NEW.min_stock AND NEW.stock IS DISTINCT FROM OLD.stock THEN
    PERFORM public.notify_emit(
      NEW.hospital_id, 'pharmacy', 'low_stock',
      'Low stock: ' || NEW.name,
      'Only ' || NEW.stock || ' left (minimum ' || NEW.min_stock || ')',
      'alert', 'high', 'medicine', NEW.id, '/inventory',
      ARRAY['pharmacist','hospital_admin'], NULL,
      'low_stock:' || NEW.id::text || ':' || to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD')
    );
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_low_medicine_stock ON public.medicines;
CREATE TRIGGER trg_notify_low_medicine_stock
AFTER UPDATE ON public.medicines
FOR EACH ROW EXECUTE FUNCTION public.notify_low_medicine_stock();

CREATE OR REPLACE FUNCTION public.notify_prescription_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_emit(
    NEW.hospital_id, 'pharmacy', 'prescription_order_created',
    'New medicine order',
    NEW.patient_name || ' (' || NEW.registration_number || ') · Dr. ' || COALESCE(NEW.doctor_name,''),
    'notification', 'normal', 'prescription_order', NEW.id, '/pharmacy',
    ARRAY['pharmacist','hospital_admin'], NULL, 'rx_order:' || NEW.id::text
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_prescription_order ON public.prescription_orders;
CREATE TRIGGER trg_notify_prescription_order
AFTER INSERT ON public.prescription_orders
FOR EACH ROW EXECUTE FUNCTION public.notify_prescription_order();

CREATE OR REPLACE FUNCTION public.notify_lab_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_emit(
      NEW.hospital_id, 'diagnostics', 'lab_order_created',
      'New lab order',
      NEW.patient_name || ' (' || NEW.patient_reg_no || ') · ' || COALESCE(NEW.category,''),
      'notification', CASE WHEN lower(COALESCE(NEW.priority,'')) IN ('urgent','stat') THEN 'critical' ELSE 'normal' END,
      'lab_order', NEW.id, '/diagnostics',
      ARRAY['lab_technician','hospital_admin'], NULL, 'lab_order:' || NEW.id::text
    );
  ELSIF TG_OP = 'UPDATE' THEN
    IF lower(COALESCE(NEW.status,'')) = 'completed' AND NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM public.notify_emit(
        NEW.hospital_id, 'diagnostics', 'lab_report_completed',
        'Lab report ready',
        NEW.patient_name || ' · ' || COALESCE(NEW.category,'') || ' report is ready',
        'notification', 'normal', 'lab_order', NEW.id, '/diagnostics',
        ARRAY['doctor','hospital_admin'], NULL, 'lab_done:' || NEW.id::text
      );
    ELSIF lower(COALESCE(NEW.status,'')) = 'cancelled' AND NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM public.notify_emit(
        NEW.hospital_id, 'diagnostics', 'lab_order_cancelled',
        'Lab test cancelled',
        NEW.patient_name || ' · ' || COALESCE(NEW.cancellation_reason,'No reason given'),
        'alert', 'high', 'lab_order', NEW.id, '/diagnostics',
        ARRAY['hospital_admin','lab_technician'], NULL, 'lab_cancel:' || NEW.id::text
      );
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_lab_order ON public.lab_orders;
CREATE TRIGGER trg_notify_lab_order
AFTER INSERT OR UPDATE ON public.lab_orders
FOR EACH ROW EXECUTE FUNCTION public.notify_lab_order();

CREATE OR REPLACE FUNCTION public.notify_ipd_admission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_emit(
      NEW.hospital_id, 'ipd', 'ipd_admission_created',
      'New IPD admission',
      NEW.patient_name || ' (' || NEW.registration_number || ') · ' || COALESCE(NEW.ward_name,'') || ' ' || COALESCE(NEW.bed_number,''),
      'notification', 'normal', 'ipd_admission', NEW.id, '/ipd',
      ARRAY['hospital_admin','nurse','doctor'], NULL, 'ipd_adm:' || NEW.id::text
    );
  ELSIF TG_OP = 'UPDATE' AND lower(COALESCE(NEW.status,'')) = 'discharged' AND NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.notify_emit(
      NEW.hospital_id, 'ipd', 'ipd_discharge', 'Patient discharged',
      NEW.patient_name || ' has been discharged',
      'notification', 'normal', 'ipd_admission', NEW.id, '/ipd',
      ARRAY['hospital_admin','nurse'], NULL, 'ipd_dis:' || NEW.id::text
    );
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_ipd_admission ON public.ipd_admissions;
CREATE TRIGGER trg_notify_ipd_admission
AFTER INSERT OR UPDATE ON public.ipd_admissions
FOR EACH ROW EXECUTE FUNCTION public.notify_ipd_admission();

CREATE OR REPLACE FUNCTION public.notify_appointment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.notify_emit(
    NEW.hospital_id, 'opd', 'appointment_created',
    'New OP booking',
    'Token ' || COALESCE(NEW.token_no::text,'-') || ' · ' || NEW.patient_name || ' · Dr. ' || COALESCE(NEW.doctor_name,''),
    'notification', 'low', 'appointment', NEW.id, '/clinic-management',
    ARRAY['receptionist','hospital_admin'], NULL, 'appt:' || NEW.id::text
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_appointment ON public.appointments;
CREATE TRIGGER trg_notify_appointment
AFTER INSERT ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.notify_appointment();
CREATE OR REPLACE FUNCTION public.validate_op_queue_status_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'In Consultation' AND OLD.status IS DISTINCT FROM 'Waiting' THEN
    RAISE EXCEPTION 'Only a Waiting appointment can be started. Refresh the queue.' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'Cancelled' AND OLD.status IS DISTINCT FROM 'Waiting' THEN
    RAISE EXCEPTION 'Only a Waiting appointment can be cancelled. Refresh the queue.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_op_queue_status_update() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_op_queue_status_update() TO authenticated, service_role;
CREATE TRIGGER trg_validate_op_queue_status_update
BEFORE UPDATE OF status ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.validate_op_queue_status_update();
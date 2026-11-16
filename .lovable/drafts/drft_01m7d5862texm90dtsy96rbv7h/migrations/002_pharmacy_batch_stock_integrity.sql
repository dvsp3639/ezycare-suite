-- Phase 3. New movements only: historical stock exceptions remain unchanged.
CREATE TABLE public.pharmacy_stock_movements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id uuid NOT NULL, medicine_id uuid NOT NULL,
 batch_no text, expiry_date date, movement_type text NOT NULL, quantity integer NOT NULL,
 stock_before integer NOT NULL, stock_after integer NOT NULL, actor_id uuid,actor_name text NOT NULL DEFAULT '',
 source_table text NOT NULL,source_id uuid NOT NULL,reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pharmacy_stock_movements TO authenticated;
GRANT ALL ON public.pharmacy_stock_movements TO service_role;
ALTER TABLE public.pharmacy_stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY pharmacy_stock_read ON public.pharmacy_stock_movements FOR SELECT TO authenticated USING(public.user_in_hospital(auth.uid(),hospital_id));
CREATE OR REPLACE FUNCTION public.pharmacy_guard_batch() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Medicine batch history cannot be deleted'; END IF;
 IF NEW.stock<0 THEN RAISE EXCEPTION 'Medicine stock cannot be negative'; END IF;
 IF TG_OP='UPDATE' AND (NEW.hospital_id IS DISTINCT FROM OLD.hospital_id OR NEW.batch_no IS DISTINCT FROM OLD.batch_no OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date OR NEW.name IS DISTINCT FROM OLD.name OR NEW.strength IS DISTINCT FROM OLD.strength) THEN RAISE EXCEPTION 'Batch identity is immutable; receive a separate batch'; END IF;
 IF current_user IN ('authenticated','anon') AND (TG_OP='INSERT' OR NEW.stock IS DISTINCT FROM OLD.stock) THEN RAISE EXCEPTION 'Stock changes require an authorized receipt, sale, return or adjustment' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pharmacy_batch_guard BEFORE INSERT OR UPDATE OR DELETE ON public.medicines FOR EACH ROW EXECUTE FUNCTION public.pharmacy_guard_batch();
CREATE OR REPLACE FUNCTION public.pharmacy_record_stock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b integer:=0;kind text;sid uuid;src text;reason text;
BEGIN
 IF TG_OP='UPDATE' THEN b:=OLD.stock; END IF;
 kind:=COALESCE(NULLIF(current_setting('pharmacy.movement',true),''),CASE WHEN TG_OP='INSERT' THEN 'batch_created' ELSE 'stock_change' END);
 sid:=COALESCE(NULLIF(current_setting('pharmacy.source_id',true),'')::uuid,NEW.id);
 src:=COALESCE(NULLIF(current_setting('pharmacy.source_table',true),''),'medicines');
 reason:=COALESCE(NULLIF(current_setting('pharmacy.reason',true),''),'Authorized medicine operation');
 IF TG_OP='INSERT' OR NEW.stock<>b THEN
 INSERT INTO public.pharmacy_stock_movements(hospital_id,medicine_id,batch_no,expiry_date,movement_type,quantity,stock_before,stock_after,actor_id,actor_name,source_table,source_id,reason)
 VALUES(NEW.hospital_id,NEW.id,NEW.batch_no,NEW.expiry_date,kind,NEW.stock-b,b,NEW.stock,auth.uid(),public.pharmacy_actor_name(),src,sid,reason);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pharmacy_stock_movement AFTER INSERT OR UPDATE ON public.medicines FOR EACH ROW EXECUTE FUNCTION public.pharmacy_record_stock();
CREATE INDEX pharmacy_fefo_lookup ON public.medicines(hospital_id,lower(name),expiry_date,id) WHERE is_active=true AND stock>0;

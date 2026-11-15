CREATE OR REPLACE FUNCTION public.hospital_setup_validate_links() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE path text; x jsonb; before_json jsonb; paths text[] := ARRAY[]::text[]; private_paths text[] := ARRAY[]::text[];
BEGIN
 IF TG_OP='UPDATE' THEN before_json:=to_jsonb(OLD); ELSE before_json:='{}'; END IF;
 IF NEW.contact ? 'verified' OR NEW.contact ? 'verificationStatus' OR NEW.contact ? 'verifiedBy' THEN IF NEW.contact IS DISTINCT FROM OLD.contact THEN RAISE EXCEPTION 'Contact verification cannot be asserted by profile editing'; END IF; END IF;
 paths:=array_append(paths,NEW.branding->>'logoPath'); paths:=array_append(paths,NEW.branding->>'letterheadPath'); paths:=array_append(paths,NEW.signatures->>'digitalSignaturePath');
 FOR x IN SELECT value FROM jsonb_each(coalesce(NEW.branding->'letterheadModules','{}')) LOOP paths:=array_append(paths,x->>'letterheadPath'); END LOOP;
 FOR x IN SELECT value FROM jsonb_array_elements(coalesce(NEW.signatures->'signatories','[]')) LOOP paths:=array_append(paths,x->>'path'); IF coalesce(btrim(x->>'name'),'')='' OR coalesce(btrim(x->>'role'),'')='' THEN RAISE EXCEPTION 'Signatory name and role required'; END IF; END LOOP;
 FOREACH path IN ARRAY paths LOOP IF coalesce(path,'')<>'' AND (TG_OP='INSERT' OR position(path IN before_json::text)=0) THEN IF path NOT LIKE NEW.hospital_id::text||'/%' OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='hospital-assets' AND name=path AND metadata->>'mimetype' IN ('image/jpeg','image/png','image/webp') AND (metadata->>'size')::bigint BETWEEN 1 AND 8388608) THEN RAISE EXCEPTION 'Image does not belong to this hospital or is not a valid raster upload'; END IF; END IF; END LOOP;
 FOR x IN SELECT value FROM jsonb_array_elements(coalesce(NEW.compliance->'certificates','[]')) LOOP private_paths:=array_append(private_paths,x->>'documentPath'); END LOOP;
 FOR x IN SELECT value FROM jsonb_array_elements(coalesce(NEW.patient_app->'insurance','[]')) LOOP private_paths:=array_append(private_paths,x->>'documentPath'); END LOOP;
 FOREACH path IN ARRAY private_paths LOOP IF coalesce(path,'')<>'' AND (path NOT LIKE NEW.hospital_id::text||'/%' OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='hospital-private' AND name=path AND metadata->>'mimetype' IN ('application/pdf','image/jpeg','image/png','image/webp') AND (metadata->>'size')::bigint BETWEEN 1 AND 10485760)) THEN RAISE EXCEPTION 'Private document not confirmed for this hospital'; END IF; END LOOP;
 IF NEW.published_snapshot IS DISTINCT FROM OLD.published_snapshot AND NEW.published_snapshot IS NOT NULL THEN
  NEW.published_snapshot:=NEW.published_snapshot || jsonb_build_object('logoPath',NEW.branding->>'logoPath','cancellationPolicy',NEW.patient_app->>'cancellationPolicy','reschedulingPolicy',NEW.patient_app->>'reschedulingPolicy','supportInformation',NEW.patient_app->>'supportInformation','confirmationInformation',NEW.patient_app->>'confirmationInformation');
  IF NEW.patient_app->>'insuranceAccepted' IS DISTINCT FROM 'true' THEN NEW.published_snapshot:=jsonb_set(NEW.published_snapshot,'{insurance}','[]'); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hospital_setup_validate_links BEFORE INSERT OR UPDATE ON public.hospital_profiles FOR EACH ROW EXECUTE FUNCTION public.hospital_setup_validate_links();
CREATE OR REPLACE FUNCTION public.hospital_setup_tariff_validate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.name IS NULL OR btrim(NEW.name)='' OR NEW.category IS NULL OR btrim(NEW.category)='' THEN RAISE EXCEPTION 'Tariff name and category required'; END IF;
 IF NEW.default_rate IS NULL OR NEW.default_rate::text IN ('NaN','Infinity','-Infinity') OR NEW.default_rate<0 THEN RAISE EXCEPTION 'Rate must be finite and nonnegative'; END IF;
 IF NEW.tax_rate IS NULL OR NEW.tax_rate::text IN ('NaN','Infinity','-Infinity') OR NEW.tax_rate NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Tax rate must be between 0 and 100'; END IF;
 IF NEW.effective_from IS NULL OR (NEW.effective_to IS NOT NULL AND NEW.effective_to<NEW.effective_from) THEN RAISE EXCEPTION 'Invalid tariff effective dates'; END IF;
 IF NEW.auto_daily AND NEW.billing_unit<>'PER_DAY' THEN RAISE EXCEPTION 'Automatic daily tariff requires PER_DAY'; END IF;
 IF TG_OP='INSERT' OR NEW.code IS DISTINCT FROM OLD.code THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.hospital_id::text,639));
  IF nullif(btrim(NEW.code),'') IS NOT NULL AND EXISTS(SELECT 1 FROM public.billing_master WHERE hospital_id=NEW.hospital_id AND lower(btrim(code))=lower(btrim(NEW.code)) AND id<>NEW.id) THEN RAISE EXCEPTION 'Service code already exists in this hospital'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER z_hospital_setup_tariff_validate BEFORE INSERT OR UPDATE ON public.billing_master FOR EACH ROW EXECUTE FUNCTION public.hospital_setup_tariff_validate();
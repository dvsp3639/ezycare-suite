CREATE OR REPLACE FUNCTION public.hospital_reg_prefix(_hospital_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _prefix text;
  _name text;
BEGIN
  SELECT NULLIF(btrim(registration_prefix), ''), name INTO _prefix, _name
  FROM public.hospitals WHERE id = _hospital_id;

  IF _prefix IS NULL AND _name IS NOT NULL THEN
    -- initials of each word, letters only, max 4 chars
    SELECT upper(substr(string_agg(left(w, 1), ''), 1, 4))
      INTO _prefix
    FROM (
      SELECT regexp_replace(w, '[^A-Za-z]', '', 'g') AS w
      FROM unnest(string_to_array(_name, ' ')) AS w
    ) s
    WHERE s.w <> '';
  END IF;

  _prefix := upper(regexp_replace(COALESCE(_prefix, ''), '[^A-Za-z0-9]', '', 'g'));

  IF _prefix IS NULL OR _prefix = '' OR upper(_prefix) IN ('EZY', 'EZYOP') THEN
    _prefix := 'HOS';
  END IF;

  RETURN _prefix;
END;
$$;

CREATE OR REPLACE FUNCTION public.next_registration_number(_hospital_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _counter integer;
BEGIN
  INSERT INTO public.registration_counters (hospital_id, counter)
  VALUES (_hospital_id, 1)
  ON CONFLICT (hospital_id)
  DO UPDATE SET counter = registration_counters.counter + 1
  RETURNING counter INTO _counter;

  RETURN public.hospital_reg_prefix(_hospital_id) || '-' || EXTRACT(YEAR FROM now())::text || '-' || LPAD(_counter::text, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.next_pharmacy_invoice_no(_hospital_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _counter integer;
BEGIN
  INSERT INTO public.registration_counters (hospital_id, counter)
  VALUES (_hospital_id, 1)
  ON CONFLICT (hospital_id)
  DO UPDATE SET counter = registration_counters.counter + 1
  RETURNING counter INTO _counter;

  RETURN public.hospital_reg_prefix(_hospital_id) || '-PHR-' || EXTRACT(YEAR FROM now())::text || '-' || LPAD(_counter::text, 5, '0');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.hospital_reg_prefix(uuid) FROM anon;
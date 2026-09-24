-- Una conversión completa por llamada; cualquier error revierte todos sus cambios.
CREATE OR REPLACE FUNCTION public.convert_quote_to_project(
  p_expected_quote jsonb,
  p_project jsonb,
  p_steps jsonb
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_quote public.quotes%ROWTYPE;
  v_project public.projects%ROWTYPE;
  v_step public.production_steps%ROWTYPE;
  v_code text;
  v_prefix text;
  v_sequence text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Debe iniciar sesión para convertir una cotización.';
  END IF;

  -- Serializa conversiones del mismo propietario, incluso desde otras pestañas.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 0));
  SELECT * INTO v_quote FROM public.quotes
    WHERE id = (p_expected_quote->>'id')::uuid AND owner_user_id = v_user
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La cotización no existe o no tiene acceso a ella.';
  END IF;
  IF v_quote.project_id IS NOT NULL OR EXISTS (
    SELECT 1 FROM public.projects WHERE quote_id = v_quote.id AND owner_user_id = v_user
  ) THEN
    RAISE EXCEPTION 'La cotización ya tiene un proyecto. Recargue los datos antes de continuar.';
  END IF;
  IF v_quote.status <> 'Aceptada' THEN
    RAISE EXCEPTION 'Solo las cotizaciones aceptadas pueden convertirse.';
  END IF;
  IF NOT (pg_catalog.to_jsonb(v_quote) @> p_expected_quote) THEN
    RAISE EXCEPTION 'La cotización cambió. Recargue los datos antes de convertirla.';
  END IF;
  IF p_steps IS NULL OR pg_catalog.jsonb_typeof(p_steps) <> 'array' THEN
    RAISE EXCEPTION 'Debe incluir las etapas de producción.';
  END IF;
  IF pg_catalog.jsonb_array_length(p_steps) = 0 THEN
    RAISE EXCEPTION 'Debe incluir las etapas de producción.';
  END IF;

  v_project := pg_catalog.jsonb_populate_record(NULL::public.projects, p_project);
  IF v_project.id IS NULL OR v_project.start_date IS NULL
     OR v_project.quote_id IS DISTINCT FROM v_quote.id
     OR v_project.client_id IS DISTINCT FROM v_quote.client_id
     OR v_project.seller_id IS DISTINCT FROM v_quote.seller_id THEN
    RAISE EXCEPTION 'El proyecto no corresponde a la cotización.';
  END IF;
  IF v_quote.client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clients WHERE id = v_quote.client_id AND owner_user_id = v_user
  ) THEN
    RAISE EXCEPTION 'El cliente no está disponible.';
  END IF;
  IF v_quote.seller_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sellers WHERE id = v_quote.seller_id AND owner_user_id = v_user
  ) THEN
    RAISE EXCEPTION 'El vendedor no está disponible.';
  END IF;

  v_prefix := 'PRO-' || pg_catalog.to_char(v_project.start_date, 'YYYY') || '-';
  SELECT (COALESCE(MAX(pg_catalog.substring(code, '[0-9]+$')::bigint), 0) + 1)::text
    INTO v_sequence FROM public.projects
    WHERE owner_user_id = v_user AND code ~ ('^' || v_prefix || '[0-9]+$');
  v_code := v_prefix || pg_catalog.lpad(v_sequence, GREATEST(4, pg_catalog.length(v_sequence)), '0');

  INSERT INTO public.projects (
    id, owner_user_id, code, client_id, quote_id, seller_id, name, image, work_type,
    price, advance, start_date, due_date, promised_date, status, phase,
    commission_rate, estimated_cost, notes
  ) VALUES (
    v_project.id, v_user, v_code, v_quote.client_id, v_quote.id, v_quote.seller_id,
    v_project.name, v_project.image, v_project.work_type, v_project.price, 0,
    v_project.start_date, v_project.due_date, v_project.promised_date,
    'Presupuesto', 'Pendiente', v_project.commission_rate, v_project.estimated_cost,
    v_project.notes
  );

  FOR v_step IN SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.production_steps, p_steps)
  LOOP
    IF v_step.project_id IS DISTINCT FROM v_project.id THEN
      RAISE EXCEPTION 'Una etapa no corresponde al proyecto.';
    END IF;
    INSERT INTO public.production_steps (
      id, owner_user_id, project_id, step_order, name, responsible,
      planned_date, done_date, status, notes
    ) VALUES (
      v_step.id, v_user, v_project.id, v_step.step_order, v_step.name,
      v_step.responsible, v_step.planned_date, v_step.done_date, v_step.status, v_step.notes
    );
  END LOOP;

  UPDATE public.quotes SET project_id = v_project.id
    WHERE id = v_quote.id AND owner_user_id = v_user;
  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.convert_quote_to_project(jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.convert_quote_to_project(jsonb, jsonb, jsonb) TO authenticated;

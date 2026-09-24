-- Ejecutar tras 0001_atomic_quote_conversion.sql. Todos los datos se revierten.
BEGIN;
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  owner_id uuid := gen_random_uuid();
  quote_id uuid := gen_random_uuid();
  v_project_id uuid := gen_random_uuid();
  q jsonb;
  p jsonb;
  steps jsonb;
  code text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  INSERT INTO public.quotes (id, owner_user_id, status, work_name)
    VALUES (quote_id, owner_id, 'Aceptada', 'Prueba transaccional');
  SELECT to_jsonb(x) - 'created_at' - 'updated_at' INTO q FROM public.quotes x WHERE id = quote_id;
  p := jsonb_build_object(
    'id', v_project_id, 'quote_id', quote_id, 'name', 'Prueba transaccional',
    'image', '', 'work_type', 'Escultura', 'price', 1200,
    'start_date', '2026-09-24', 'due_date', '2026-11-23', 'promised_date', '2026-11-23',
    'commission_rate', 0, 'estimated_cost', 400, 'notes', ''
  );
  steps := jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'project_id', v_project_id, 'step_order', 1,
      'name', 'Diseño', 'responsible', '', 'planned_date', '2026-09-24', 'status', 'Pendiente', 'notes', ''),
    jsonb_build_object('id', gen_random_uuid(), 'project_id', v_project_id, 'step_order', 2,
      'name', 'Producción', 'responsible', '', 'planned_date', '2026-10-03', 'status', 'Pendiente', 'notes', '')
  );

  -- Un fallo en la segunda etapa revierte incluso la primera etapa y el proyecto.
  BEGIN
    PERFORM public.convert_quote_to_project(q, p, jsonb_set(steps, '{1,id}', '"uuid-invalido"'));
    RAISE EXCEPTION 'TEST: aceptó un identificador inválido';
  EXCEPTION WHEN invalid_text_representation THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM public.projects WHERE id = v_project_id)
     OR EXISTS (SELECT 1 FROM public.production_steps WHERE project_id = v_project_id) THEN
    RAISE EXCEPTION 'TEST: quedaron registros después del error';
  END IF;
  IF (SELECT project_id IS NOT NULL FROM public.quotes WHERE id = quote_id) THEN
    RAISE EXCEPTION 'TEST: la cotización quedó enlazada después del error';
  END IF;

  BEGIN
    PERFORM public.convert_quote_to_project(q, p, '[]');
    RAISE EXCEPTION 'TEST: aceptó una conversión sin etapas';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Debe incluir las etapas de producción.' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.convert_quote_to_project(jsonb_set(q, '{work_name}', '"Versión antigua"'), p, steps);
    RAISE EXCEPTION 'TEST: aceptó una cotización desactualizada';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'La cotización cambió. Recargue los datos antes de convertirla.' THEN RAISE; END IF;
  END;

  PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  BEGIN
    PERFORM public.convert_quote_to_project(q, p, steps);
    RAISE EXCEPTION 'TEST: permitió convertir datos de otro propietario';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'La cotización no existe o no tiene acceso a ella.' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.convert_quote_to_project(q, p, steps);
    RAISE EXCEPTION 'TEST: permitió convertir sin sesión';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Debe iniciar sesión para convertir una cotización.' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);

  UPDATE public.quotes SET status = 'Borrador' WHERE id = quote_id;
  BEGIN
    PERFORM public.convert_quote_to_project(q, p, steps);
    RAISE EXCEPTION 'TEST: permitió convertir un borrador';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Solo las cotizaciones aceptadas pueden convertirse.' THEN RAISE; END IF;
  END;
  UPDATE public.quotes SET status = 'Aceptada' WHERE id = quote_id;

  code := public.convert_quote_to_project(q, p, steps);
  IF code <> 'PRO-2026-0001'
     OR (SELECT count(*) FROM public.projects WHERE id = v_project_id) <> 1
     OR (SELECT count(*) FROM public.production_steps s WHERE s.project_id = (p->>'id')::uuid) <> 2
     OR (SELECT x.project_id FROM public.quotes x WHERE id = quote_id) IS DISTINCT FROM v_project_id THEN
    RAISE EXCEPTION 'TEST: la conversión no guardó el conjunto completo';
  END IF;
  BEGIN
    PERFORM public.convert_quote_to_project(q, jsonb_set(p, '{id}', to_jsonb(gen_random_uuid())), steps);
    RAISE EXCEPTION 'TEST: permitió una conversión duplicada';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'La cotización ya tiene un proyecto. Recargue los datos antes de continuar.' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.projects WHERE owner_user_id = owner_id) <> 1 THEN
    RAISE EXCEPTION 'TEST: creó proyectos duplicados';
  END IF;
END;
$$;
ROLLBACK;

-- Prueba de permisos y validación. Todos los registros de prueba se revierten.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'b1111111-1111-4111-8111-111111111111', true);
INSERT INTO public.valverde_knowledge (id, title, category, content, source, status, author)
VALUES ('b3333333-3333-4333-8333-333333333333', 'Prueba temporal de aislamiento', 'Procedimiento', 'Registro exclusivo de la prueba', 'Prueba SQL', 'Validado', 'Autor de prueba');
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.valverde_knowledge WHERE id = 'b3333333-3333-4333-8333-333333333333') THEN
    RAISE EXCEPTION 'El propietario no puede consultar su entrada';
  END IF;
  BEGIN
    INSERT INTO public.valverde_knowledge (title, category, content, status, author) VALUES ('Sin fuente', 'Precios', 'Prueba', 'Validado', 'Autor de prueba');
    RAISE EXCEPTION 'Se permitió validar sin fuente';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
SELECT set_config('request.jwt.claim.sub', 'b2222222-2222-4222-8222-222222222222', true);
DO $$ DECLARE affected integer; BEGIN
  IF EXISTS (SELECT 1 FROM public.valverde_knowledge WHERE id = 'b3333333-3333-4333-8333-333333333333') THEN
    RAISE EXCEPTION 'Otro usuario puede consultar la entrada';
  END IF;
  UPDATE public.valverde_knowledge SET content = 'Cambio no autorizado' WHERE id = 'b3333333-3333-4333-8333-333333333333';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'Otro usuario puede modificar la entrada'; END IF;
  DELETE FROM public.valverde_knowledge WHERE id = 'b3333333-3333-4333-8333-333333333333';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'Otro usuario puede eliminar la entrada'; END IF;
  BEGIN
    INSERT INTO public.valverde_knowledge (owner_user_id, title, category, content, author) VALUES ('b1111111-1111-4111-8111-111111111111', 'Propietario ajeno', 'Error', 'Prueba', 'Autor de prueba');
    RAISE EXCEPTION 'Se permitió suplantar al propietario';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT set_config('request.jwt.claim.sub', 'b1111111-1111-4111-8111-111111111111', true);
DO $$ DECLARE affected integer; BEGIN
  BEGIN
    INSERT INTO public.valverde_knowledge (title, category, content) VALUES ('Sin autor', 'Calidad', 'Prueba');
    RAISE EXCEPTION 'Se permitió guardar sin autor';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.valverde_knowledge (title, category, content, author) VALUES ('Categoría retirada', 'Experiencia', 'Prueba', 'Autor de prueba');
    RAISE EXCEPTION 'Se permitió una categoría retirada';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE public.valverde_knowledge SET status = 'Borrador' WHERE id = 'b3333333-3333-4333-8333-333333333333';
  IF EXISTS (SELECT 1 FROM public.valverde_knowledge WHERE id = 'b3333333-3333-4333-8333-333333333333' AND status = 'Validado') THEN
    RAISE EXCEPTION 'No se retiró la validación';
  END IF;
  DELETE FROM public.valverde_knowledge WHERE id = 'b3333333-3333-4333-8333-333333333333';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'El propietario no puede eliminar su entrada'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF has_table_privilege('anon', 'public.valverde_knowledge', 'SELECT') THEN
    RAISE EXCEPTION 'La tabla permite lectura anónima';
  END IF;
END $$;
ROLLBACK;

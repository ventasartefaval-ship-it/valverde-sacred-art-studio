-- No conserva datos: todos los casos se revierten al finalizar.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c1111111-1111-4111-8111-111111111111', true);
INSERT INTO public.sellers (id, name, commission_rate) VALUES ('c2222222-2222-4222-8222-222222222222', 'Vendedor de prueba temporal', 10);
INSERT INTO public.projects (id, seller_id, name, price, advance, commission_rate, commission_basis) VALUES ('c3333333-3333-4333-8333-333333333333', 'c2222222-2222-4222-8222-222222222222', 'Obra de prueba temporal', 1000, 500, 10, 'collections');
DO $$
DECLARE
  h jsonb := '{"id":"c4444444-4444-4444-8444-444444444444","seller_id":"c2222222-2222-4222-8222-222222222222","client_id":null,"project_id":null,"client_reference":"Referencia de prueba","work_reference":"Obra fuera del sistema","generated_on":"2025-02-01","total":100,"opening_paid":20,"notes":"Solo prueba"}'::jsonb;
  p jsonb := '{"id":"c5555555-5555-4555-8555-555555555555","seller_id":"c2222222-2222-4222-8222-222222222222","project_id":null,"historical_commission_id":"c4444444-4444-4444-8444-444444444444","date":"2026-09-26","amount":30,"method":"Transferencia","note":"Solo prueba"}'::jsonb;
  rejected boolean; balance numeric;
BEGIN
  PERFORM public.register_historical_commission(h);
  PERFORM public.register_historical_commission(h);
  IF (SELECT count(*) FROM public.historical_commissions WHERE id=(h->>'id')::uuid) <> 1 THEN RAISE EXCEPTION 'El reintento duplicó la comisión'; END IF;
  IF EXISTS (SELECT 1 FROM public.commission_payments WHERE historical_commission_id=(h->>'id')::uuid) THEN RAISE EXCEPTION 'Se inventó una fecha de pago para el abono inicial'; END IF;
  PERFORM public.register_commission_payment(p);
  PERFORM public.register_commission_payment(p);
  IF (SELECT count(*) FROM public.commission_payments WHERE historical_commission_id=(h->>'id')::uuid) <> 1 THEN RAISE EXCEPTION 'El reintento duplicó el pago'; END IF;
  SELECT total-opening_paid-(SELECT sum(amount) FROM public.commission_payments WHERE historical_commission_id=(h->>'id')::uuid) INTO balance FROM public.historical_commissions WHERE id=(h->>'id')::uuid;
  IF balance <> 50 THEN RAISE EXCEPTION 'Saldo incorrecto después del pago parcial'; END IF;
  rejected := false;
  BEGIN PERFORM public.register_commission_payment(p || '{"id":"c6666666-6666-4666-8666-666666666666","amount":50.01}'::jsonb); EXCEPTION WHEN raise_exception THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se permitió sobrepagar'; END IF;
  PERFORM public.register_commission_payment(p || '{"id":"c6666666-6666-4666-8666-666666666666","amount":49.99}'::jsonb);
  SELECT total-opening_paid-(SELECT sum(amount) FROM public.commission_payments WHERE historical_commission_id=(h->>'id')::uuid) INTO balance FROM public.historical_commissions WHERE id=(h->>'id')::uuid;
  IF balance <> 0.01 THEN RAISE EXCEPTION 'Se perdió el último centavo'; END IF;
  PERFORM public.register_commission_payment(p || '{"id":"c7777777-7777-4777-8777-777777777777","amount":0.01}'::jsonb);
  PERFORM public.register_commission_payment(p); -- Reintento tras saldo cero sigue siendo idempotente.
  SELECT total-opening_paid-(SELECT sum(amount) FROM public.commission_payments WHERE historical_commission_id=(h->>'id')::uuid) INTO balance FROM public.historical_commissions WHERE id=(h->>'id')::uuid;
  IF balance <> 0 THEN RAISE EXCEPTION 'No se cerró el saldo'; END IF;
  rejected := false;
  BEGIN PERFORM public.register_historical_commission(h || '{"id":"c8888888-8888-4888-8888-888888888888","project_id":"c3333333-3333-4333-8333-333333333333"}'::jsonb); EXCEPTION WHEN raise_exception THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se duplicó una comisión ya automática'; END IF;
  PERFORM public.register_commission_payment(p || '{"id":"c9999999-9999-4999-8999-999999999999","historical_commission_id":null,"project_id":"c3333333-3333-4333-8333-333333333333","amount":20}'::jsonb);
  IF (SELECT sum(amount) FROM public.commission_payments WHERE project_id='c3333333-3333-4333-8333-333333333333') <> 20 THEN RAISE EXCEPTION 'Se mezclaron pagos históricos con el proyecto'; END IF;
  rejected := false;
  BEGIN PERFORM public.register_commission_payment(p || '{"id":"ca000000-0000-4000-8000-000000000000","historical_commission_id":null,"project_id":"c3333333-3333-4333-8333-333333333333","amount":30.01}'::jsonb); EXCEPTION WHEN raise_exception THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se sobrepagó la comisión automática'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub', 'cb111111-1111-4111-8111-111111111111', true);
DO $$ DECLARE rejected boolean := false; BEGIN
  IF EXISTS (SELECT 1 FROM public.historical_commissions WHERE id='c4444444-4444-4444-8444-444444444444') THEN RAISE EXCEPTION 'Fuga entre usuarios'; END IF;
  BEGIN PERFORM public.register_commission_payment('{"id":"cb222222-2222-4222-8222-222222222222","seller_id":"c2222222-2222-4222-8222-222222222222","project_id":null,"historical_commission_id":"c4444444-4444-4444-8444-444444444444","date":"2026-09-26","amount":1,"method":"Transferencia","note":"Prueba"}'::jsonb); EXCEPTION WHEN raise_exception THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se pudo pagar una comisión ajena'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF has_table_privilege('anon','public.historical_commissions','SELECT') THEN RAISE EXCEPTION 'Acceso anónimo permitido'; END IF;
END $$;
ROLLBACK;

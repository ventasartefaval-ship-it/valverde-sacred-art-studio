-- Datos aislados que se revierten al finalizar; nunca se conservan ejemplos.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e1111111-1111-4111-8111-111111111111', true);
INSERT INTO public.sellers (id,name,commission_rate) VALUES ('e2222222-2222-4222-8222-222222222222','Prueba temporal',10);
INSERT INTO public.molds (id,name,cost,estimated_copies) VALUES ('e4444444-4444-4444-8444-444444444444','Prueba temporal',640,10);
INSERT INTO public.projects (id,seller_id,mold_id,name,price,advance,commission_rate) VALUES ('e3333333-3333-4333-8333-333333333333','e2222222-2222-4222-8222-222222222222','e4444444-4444-4444-8444-444444444444','Prueba temporal',1000,0,10);
UPDATE public.projects SET estimated_cost=400 WHERE id='e3333333-3333-4333-8333-333333333333';
DO $$ BEGIN
  -- El molde real prevalece frente al estimado.
  IF public.project_commission_generated('e3333333-3333-4333-8333-333333333333') <> 93.6 THEN RAISE EXCEPTION 'Molde real ignorado'; END IF;
END $$;
UPDATE public.projects SET mold_id=NULL,price=5200,estimated_cost=1224 WHERE id='e3333333-3333-4333-8333-333333333333';
DO $$ BEGIN
  IF public.project_commission_generated('e3333333-3333-4333-8333-333333333333') <> 0 THEN RAISE EXCEPTION 'El estimado genera una comisión indebida'; END IF;
END $$;
UPDATE public.projects SET mold_id='e4444444-4444-4444-8444-444444444444',price=1000 WHERE id='e3333333-3333-4333-8333-333333333333';
INSERT INTO public.cost_entries (project_id,amount) VALUES ('e3333333-3333-4333-8333-333333333333',200);
INSERT INTO public.labor_entries (project_id,amount) VALUES ('e3333333-3333-4333-8333-333333333333',100);
DO $$
DECLARE rejected boolean := false;
BEGIN
  IF (SELECT commission_basis FROM public.projects WHERE id='e3333333-3333-4333-8333-333333333333') <> 'profit' THEN RAISE EXCEPTION 'Nueva obra sin regla de utilidad'; END IF;
  IF public.project_commission_generated('e3333333-3333-4333-8333-333333333333') <> 63.6 THEN RAISE EXCEPTION 'Base de costos incorrecta'; END IF;
  BEGIN UPDATE public.projects SET commission_basis='collections' WHERE id='e3333333-3333-4333-8333-333333333333'; EXCEPTION WHEN raise_exception THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Se permite cambiar la regla existente'; END IF;
  INSERT INTO public.commission_payments (seller_id,project_id,amount) VALUES ('e2222222-2222-4222-8222-222222222222','e3333333-3333-4333-8333-333333333333',20);
  rejected:=false;
  BEGIN INSERT INTO public.commission_payments (seller_id,project_id,amount) VALUES ('e2222222-2222-4222-8222-222222222222','e3333333-3333-4333-8333-333333333333',43.61); EXCEPTION WHEN raise_exception THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Sobrepago permitido'; END IF;
  INSERT INTO public.commission_payments (seller_id,project_id,amount) VALUES ('e2222222-2222-4222-8222-222222222222','e3333333-3333-4333-8333-333333333333',43.6);
  IF (SELECT sum(amount) FROM public.commission_payments WHERE project_id='e3333333-3333-4333-8333-333333333333') <> 63.6 THEN RAISE EXCEPTION 'Pago incompleto'; END IF;
  UPDATE public.projects SET price=300 WHERE id='e3333333-3333-4333-8333-333333333333';
  IF public.project_commission_generated('e3333333-3333-4333-8333-333333333333') <> 0 THEN RAISE EXCEPTION 'Comisión sobre pérdida'; END IF;
END $$;
ROLLBACK;

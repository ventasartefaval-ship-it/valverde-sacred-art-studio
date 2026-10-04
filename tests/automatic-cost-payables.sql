-- Execute inside a transaction, after migration; roll back all synthetic data.
SELECT set_config('request.jwt.claim.sub',(SELECT owner_user_id::text FROM public.projects LIMIT 1),true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE entry_id uuid:=gen_random_uuid(); account_id uuid; other_id uuid; original_supplier uuid;
BEGIN
 INSERT INTO public.labor_entries(id,person,amount,quantity,rate) VALUES(entry_id,'__prueba_vinculo__',700,1,700);
 SELECT id,supplier_id INTO account_id,original_supplier FROM public.supplier_purchases WHERE source_labor_id=entry_id;
 IF account_id IS NULL THEN RAISE EXCEPTION 'Missing account'; END IF;
 UPDATE public.supplier_purchases SET paid=200 WHERE id=account_id;
 UPDATE public.labor_entries SET amount=800,rate=800 WHERE id=entry_id;
 IF (SELECT count(*) FROM public.supplier_purchases WHERE source_labor_id=entry_id)<>1 OR NOT EXISTS(SELECT 1 FROM public.supplier_purchases WHERE id=account_id AND total=800 AND paid=200) THEN RAISE EXCEPTION 'Duplicate or payment lost'; END IF;
 BEGIN UPDATE public.labor_entries SET amount=100 WHERE id=entry_id; RAISE EXCEPTION 'Accepted less than paid'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='Accepted less than paid' THEN RAISE; END IF; END;
 BEGIN DELETE FROM public.labor_entries WHERE id=entry_id; RAISE EXCEPTION 'Deleted paid cost'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='Deleted paid cost' THEN RAISE; END IF; END;
 BEGIN DELETE FROM public.suppliers WHERE id=original_supplier; RAISE EXCEPTION 'Deleted linked supplier'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='Deleted linked supplier' THEN RAISE; END IF; END;
 BEGIN UPDATE public.supplier_purchases SET total=900 WHERE id=account_id; RAISE EXCEPTION 'Detached amount'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='Detached amount' THEN RAISE; END IF; END;
 INSERT INTO public.cost_entries(supplier,amount,concept) VALUES('__prueba_vinculo__',30,'Material de prueba') RETURNING id INTO other_id;
 IF NOT EXISTS(SELECT 1 FROM public.supplier_purchases WHERE source_cost_id=other_id AND total=30 AND paid=0) THEN RAISE EXCEPTION 'Missing expense payable'; END IF;
 DELETE FROM public.cost_entries WHERE id=other_id;
 IF EXISTS(SELECT 1 FROM public.supplier_purchases WHERE source_cost_id=other_id) THEN RAISE EXCEPTION 'Orphan account'; END IF;
 INSERT INTO public.labor_entries(person,amount,payable_auto) VALUES('__historico_prueba__',500,false) RETURNING id INTO other_id;
 IF EXISTS(SELECT 1 FROM public.supplier_purchases WHERE source_labor_id=other_id) THEN RAISE EXCEPTION 'Historical debt invented'; END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 IF EXISTS(SELECT 1 FROM public.supplier_purchases WHERE id=account_id) THEN RAISE EXCEPTION 'RLS failed'; END IF;
END $$;
SELECT 'automatic accounts, partial payments, updates, deletions, historical preservation and RLS passed' AS result;

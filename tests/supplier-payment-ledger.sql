BEGIN;
SELECT set_config('request.jwt.claim.sub',(SELECT owner_user_id::text FROM public.supplier_purchases WHERE total>paid LIMIT 1),true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE a public.supplier_purchases; before_count integer; no_supplier uuid;
BEGIN
SELECT * INTO a FROM public.supplier_purchases WHERE total-paid>=1 LIMIT 1;
SELECT count(*) INTO before_count FROM public.supplier_payment_entries;
PERFORM public.record_supplier_payment(a.id,1,'2026-10-06','Prueba transaccional',a.paid);
IF NOT EXISTS(SELECT 1 FROM public.supplier_payment_entries WHERE purchase_id=a.id AND amount=1 AND payment_date='2026-10-06' AND kind='payment') THEN RAISE EXCEPTION 'Missing dated entry'; END IF;
IF (SELECT paid FROM public.supplier_purchases WHERE id=a.id)<>a.paid+1 THEN RAISE EXCEPTION 'Balance incorrect'; END IF;
BEGIN
PERFORM public.record_supplier_payment(a.id,1,'2026-10-06','Duplicate',a.paid);
RAISE EXCEPTION 'Duplicate accepted';
EXCEPTION WHEN raise_exception THEN IF SQLERRM='Duplicate accepted' THEN RAISE; END IF;
END;
IF (SELECT count(*) FROM public.supplier_payment_entries)<>before_count+1 THEN RAISE EXCEPTION 'Duplicate ledger'; END IF;
INSERT INTO public.supplier_purchases(total,concept) VALUES(10,'Prueba sin proveedor') RETURNING id INTO no_supplier;
BEGIN
 PERFORM public.record_supplier_payment(no_supplier,1,'2026-10-08','',0);
 RAISE EXCEPTION 'Missing supplier accepted';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM<>'Seleccione el proveedor antes de registrar un abono' THEN RAISE; END IF;
END;
BEGIN
 PERFORM public.record_supplier_payment(a.id,1,NULL,'',a.paid+1);
 RAISE EXCEPTION 'Missing date accepted';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM<>'Monto y fecha de pago inválidos' THEN RAISE; END IF;
END;
PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
IF EXISTS(SELECT 1 FROM public.supplier_payment_entries) THEN RAISE EXCEPTION 'RLS failed'; END IF;
END $$;
ROLLBACK;
SELECT 'Dated payment, balance, duplicate protection and RLS passed; test rolled back' result;

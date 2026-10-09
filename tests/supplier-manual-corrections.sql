BEGIN;
SELECT set_config('request.jwt.claim.sub',(SELECT owner_user_id::text FROM supplier_purchases LIMIT 1),true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE account_id uuid; entry_id uuid; linked_id uuid; labor_id uuid;
BEGIN
 INSERT INTO supplier_purchases(supplier_id,total,concept) VALUES((SELECT id FROM suppliers LIMIT 1),100,'Prueba transaccional') RETURNING id INTO account_id;
 PERFORM record_supplier_payment(account_id,20,'2026-10-08','Prueba',0);
 SELECT id INTO entry_id FROM supplier_payment_entries WHERE purchase_id=account_id;
 PERFORM correct_supplier_entry(entry_id,10,20,'Corregir importe de prueba');
 IF (SELECT paid FROM supplier_purchases WHERE id=account_id)<>10 OR (SELECT sum(amount) FROM supplier_payment_entries WHERE purchase_id=account_id)<>10 THEN RAISE EXCEPTION 'Correction duplicated balance'; END IF;
 IF (SELECT amount FROM supplier_payment_entries WHERE id=entry_id)<>20 THEN RAISE EXCEPTION 'Original changed'; END IF;
 BEGIN PERFORM correct_supplier_entry(entry_id,0,20,'Reintento desactualizado'); RAISE EXCEPTION 'Stale accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='Stale accepted' THEN RAISE; END IF; END;
 PERFORM correct_supplier_entry(entry_id,0,10,'Duplicado de prueba');
 IF (SELECT paid FROM supplier_purchases WHERE id=account_id)<>0 THEN RAISE EXCEPTION 'Void balance wrong'; END IF;
 IF EXISTS(SELECT 1 FROM supplier_payment_entries WHERE purchase_id=account_id AND payment_date IS DISTINCT FROM '2026-10-08'::date) THEN RAISE EXCEPTION 'Date invented'; END IF;
 INSERT INTO labor_entries(person,amount,quantity,rate) VALUES('__prueba_anulacion__',700,1,700) RETURNING id INTO labor_id;
 SELECT id INTO linked_id FROM supplier_purchases WHERE source_labor_id=labor_id;
 PERFORM cancel_supplier_account(linked_id,0,700,'Prueba anulación vinculada');
 IF NOT EXISTS(SELECT 1 FROM supplier_purchases WHERE id=linked_id AND cancelled_at IS NOT NULL AND total=700 AND paid=0) OR NOT EXISTS(SELECT 1 FROM labor_entries WHERE id=labor_id AND amount=700) THEN RAISE EXCEPTION 'Cancellation altered source or original'; END IF;
 BEGIN PERFORM record_supplier_payment(linked_id,1,'2026-10-08','',0); RAISE EXCEPTION 'Cancelled payment accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'La cuenta está anulada' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN PERFORM correct_supplier_entry(entry_id,1,0,'Otro usuario'); RAISE EXCEPTION 'Cross owner accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Movimiento no disponible' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM supplier_payment_audit) THEN RAISE EXCEPTION 'Audit RLS failed'; END IF;
END $$;
ROLLBACK;
SELECT 'Corrections, reversals, dates, concurrency, linked cancellation and RLS passed; all tests rolled back' result;

-- Preserve all ledger entries and balances; require supplier for new payments.
BEGIN;
CREATE OR REPLACE FUNCTION public.record_supplier_payment(p_purchase_id uuid,p_amount numeric,p_date date,p_note text,p_expected_paid numeric) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE account public.supplier_purchases;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicie sesión'; END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_date IS NULL OR p_expected_paid IS NULL THEN RAISE EXCEPTION 'Monto y fecha de pago inválidos'; END IF;
 SELECT * INTO account FROM public.supplier_purchases WHERE id=p_purchase_id AND owner_user_id=auth.uid() FOR UPDATE;
 IF account.id IS NULL THEN RAISE EXCEPTION 'Cuenta no disponible'; END IF;
 IF account.supplier_id IS NULL THEN RAISE EXCEPTION 'Seleccione el proveedor antes de registrar un abono'; END IF;
 IF account.paid<>p_expected_paid THEN RAISE EXCEPTION 'El saldo cambió. Actualice antes de reintentar'; END IF;
 IF account.paid+p_amount>account.total THEN RAISE EXCEPTION 'El abono supera el saldo pendiente'; END IF;
 PERFORM set_config('valverde.payment_date',p_date::text,true);
 PERFORM set_config('valverde.payment_note',coalesce(p_note,''),true);
 UPDATE public.supplier_purchases SET paid=paid+p_amount WHERE id=account.id;
 PERFORM set_config('valverde.payment_date','',true);
 PERFORM set_config('valverde.payment_note','',true);
END $$;
COMMIT;

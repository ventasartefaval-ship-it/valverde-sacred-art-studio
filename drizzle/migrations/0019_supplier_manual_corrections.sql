BEGIN;
ALTER TABLE public.supplier_purchases ADD COLUMN cancelled_at timestamptz, ADD COLUMN cancellation_reason text NOT NULL DEFAULT '';
ALTER TABLE public.supplier_payment_entries ADD COLUMN corrected_amount numeric(16,2);
CREATE TABLE public.supplier_payment_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 purchase_id uuid NOT NULL, entry_id uuid, action text NOT NULL, reason text NOT NULL,
 before_data jsonb NOT NULL, after_data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.supplier_payment_audit ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.supplier_payment_audit TO authenticated;
CREATE POLICY audit_owner ON public.supplier_payment_audit FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE FUNCTION public.correct_supplier_entry(p_id uuid,p_amount numeric,p_expected numeric,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.supplier_payment_entries; a public.supplier_purchases; delta numeric;
BEGIN
 IF auth.uid() IS NULL OR length(trim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'Indique el motivo de la corrección'; END IF;
 SELECT * INTO e FROM public.supplier_payment_entries WHERE id=p_id AND owner_user_id=auth.uid();
 IF e.id IS NULL THEN RAISE EXCEPTION 'Movimiento no disponible'; END IF;
 SELECT * INTO a FROM public.supplier_purchases WHERE id=e.purchase_id AND owner_user_id=auth.uid() FOR UPDATE;
 SELECT * INTO e FROM public.supplier_payment_entries WHERE id=p_id AND owner_user_id=auth.uid() FOR UPDATE;
 IF e.kind NOT IN ('historical','payment') OR a.id IS NULL OR a.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'Este movimiento no admite corrección'; END IF;
 IF p_amount IS NULL OR p_amount<0 OR p_amount<>round(p_amount,2) OR p_expected IS DISTINCT FROM coalesce(e.corrected_amount,e.amount) THEN RAISE EXCEPTION 'Monto inválido o movimiento actualizado. Recargue antes de continuar'; END IF;
 delta:=p_amount-coalesce(e.corrected_amount,e.amount);
 IF delta=0 THEN RETURN; END IF;
 IF a.paid+delta<0 OR a.paid+delta>a.total THEN RAISE EXCEPTION 'La corrección dejaría un saldo inválido. Revise los ajustes anteriores de esta cuenta'; END IF;
 PERFORM set_config('valverde.payment_date',coalesce(e.payment_date::text,''),true);
 PERFORM set_config('valverde.payment_note','Corrección de '||e.id::text||': '||p_reason,true);
 UPDATE public.supplier_purchases SET paid=paid+delta WHERE id=a.id;
 PERFORM set_config('valverde.payment_date','',true);
 PERFORM set_config('valverde.payment_note','',true);
 UPDATE public.supplier_payment_entries SET corrected_amount=p_amount WHERE id=e.id;
 INSERT INTO public.supplier_payment_audit(owner_user_id,purchase_id,entry_id,action,reason,before_data,after_data) VALUES(auth.uid(),a.id,e.id,CASE WHEN p_amount=0 THEN 'anular movimiento' ELSE 'corregir movimiento' END,p_reason,to_jsonb(e),jsonb_build_object('corrected_amount',p_amount,'delta',delta));
END $$;
CREATE FUNCTION public.cancel_supplier_account(p_id uuid,p_expected_paid numeric,p_expected_total numeric,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.supplier_purchases;
BEGIN
 SELECT * INTO a FROM public.supplier_purchases WHERE id=p_id AND owner_user_id=auth.uid() FOR UPDATE;
 IF auth.uid() IS NULL OR a.id IS NULL THEN RAISE EXCEPTION 'Cuenta no disponible'; END IF;
 IF a.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'La cuenta ya está anulada'; END IF;
 IF a.paid IS DISTINCT FROM p_expected_paid OR a.total IS DISTINCT FROM p_expected_total THEN RAISE EXCEPTION 'La cuenta cambió. Recargue antes de anular'; END IF;
 IF length(trim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'Indique el motivo de anulación'; END IF;
 UPDATE public.supplier_purchases SET cancelled_at=now(),cancellation_reason=p_reason WHERE id=a.id;
 INSERT INTO public.supplier_payment_audit(owner_user_id,purchase_id,action,reason,before_data,after_data) VALUES(auth.uid(),a.id,'anular cuenta',p_reason,to_jsonb(a),jsonb_build_object('cancelled',true));
END $$;
REVOKE ALL ON FUNCTION public.correct_supplier_entry(uuid,numeric,numeric,text),public.cancel_supplier_account(uuid,numeric,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.correct_supplier_entry(uuid,numeric,numeric,text),public.cancel_supplier_account(uuid,numeric,numeric,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.record_supplier_payment(p_purchase_id uuid,p_amount numeric,p_date date,p_note text,p_expected_paid numeric) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE account public.supplier_purchases;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicie sesión'; END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_date IS NULL OR p_expected_paid IS NULL THEN RAISE EXCEPTION 'Monto y fecha de pago inválidos'; END IF;
 SELECT * INTO account FROM public.supplier_purchases WHERE id=p_purchase_id AND owner_user_id=auth.uid() FOR UPDATE;
 IF account.id IS NULL THEN RAISE EXCEPTION 'Cuenta no disponible'; END IF;
 IF account.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'La cuenta está anulada'; END IF;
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

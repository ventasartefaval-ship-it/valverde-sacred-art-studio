-- Dated supplier payments; preserve historical totals without inventing dates.
BEGIN;
CREATE TABLE public.supplier_payment_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 purchase_id uuid NOT NULL REFERENCES public.supplier_purchases(id) ON DELETE RESTRICT,
 payment_date date,
 amount numeric(16,2) NOT NULL CHECK(amount<>0),
 kind text NOT NULL CHECK(kind IN ('historical','payment','adjustment')),
 note text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.supplier_payment_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.supplier_payment_entries TO authenticated;
CREATE POLICY supplier_payment_owner ON public.supplier_payment_entries FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE INDEX supplier_payment_period ON public.supplier_payment_entries(owner_user_id,payment_date);
INSERT INTO public.supplier_payment_entries(owner_user_id,purchase_id,payment_date,amount,kind,note)
SELECT owner_user_id,id,NULL,paid,'historical','Acumulado anterior sin fecha de cada abono' FROM public.supplier_purchases WHERE paid<>0;
CREATE FUNCTION public.capture_supplier_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE delta numeric; dated text;
BEGIN
 delta:=NEW.paid-CASE WHEN TG_OP='INSERT' THEN 0 ELSE OLD.paid END;
 IF delta<>0 THEN
  dated:=nullif(current_setting('valverde.payment_date',true),'');
  INSERT INTO public.supplier_payment_entries(owner_user_id,purchase_id,payment_date,amount,kind,note)
  VALUES(NEW.owner_user_id,NEW.id,dated::date,delta,CASE WHEN dated IS NOT NULL AND delta>0 THEN 'payment' ELSE 'adjustment' END,coalesce(current_setting('valverde.payment_note',true),''));
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_supplier_payment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER capture_supplier_payment AFTER INSERT OR UPDATE OF paid ON public.supplier_purchases FOR EACH ROW EXECUTE FUNCTION public.capture_supplier_payment();
CREATE FUNCTION public.record_supplier_payment(p_purchase_id uuid,p_amount numeric,p_date date,p_note text,p_expected_paid numeric) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE account public.supplier_purchases;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicie sesión'; END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_date IS NULL OR p_expected_paid IS NULL THEN RAISE EXCEPTION 'Monto y fecha de pago inválidos'; END IF;
 SELECT * INTO account FROM public.supplier_purchases WHERE id=p_purchase_id AND owner_user_id=auth.uid() FOR UPDATE;
 IF account.id IS NULL THEN RAISE EXCEPTION 'Cuenta no disponible'; END IF;
 IF account.paid<>p_expected_paid THEN RAISE EXCEPTION 'El saldo cambió. Actualice antes de reintentar'; END IF;
 IF account.paid+p_amount>account.total THEN RAISE EXCEPTION 'El abono supera el saldo pendiente'; END IF;
 PERFORM set_config('valverde.payment_date',p_date::text,true);
 PERFORM set_config('valverde.payment_note',coalesce(p_note,''),true);
 UPDATE public.supplier_purchases SET paid=paid+p_amount WHERE id=account.id;
 PERFORM set_config('valverde.payment_date','',true);
 PERFORM set_config('valverde.payment_note','',true);
END $$;
REVOKE ALL ON FUNCTION public.record_supplier_payment(uuid,numeric,date,text,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_supplier_payment(uuid,numeric,date,text,numeric) TO authenticated;
COMMIT;

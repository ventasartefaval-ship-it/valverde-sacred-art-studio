BEGIN;
-- Independent ledger: never writes sales, costs, supplier accounts or prior records.
CREATE TABLE public.loans (
 id uuid PRIMARY KEY, owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 direction text NOT NULL CHECK(direction IN ('received','granted')),
 person text NOT NULL CHECK(length(trim(person))>0), date date NOT NULL,
 principal numeric(14,2) NOT NULL CHECK(principal>0 AND principal<1000000000000),
 interest numeric(14,2) NOT NULL DEFAULT 0 CHECK(interest>=0 AND interest<1000000000000),
 concept text NOT NULL DEFAULT '', due_date date, voided boolean NOT NULL DEFAULT false,
 void_reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(due_date IS NULL OR due_date>=date)
);
CREATE TABLE public.loan_payments (
 id uuid PRIMARY KEY, owner_user_id uuid NOT NULL DEFAULT auth.uid(), loan_id uuid NOT NULL REFERENCES public.loans(id),
 date date NOT NULL, principal numeric(14,2) NOT NULL CHECK(principal>=0 AND principal<1000000000000),
 interest numeric(14,2) NOT NULL DEFAULT 0 CHECK(interest>=0 AND interest<1000000000000),
 note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),CHECK(principal+interest>0)
);
CREATE TABLE public.loan_audit(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_user_id uuid NOT NULL,actor_id uuid NOT NULL,actor_email text,entity text NOT NULL,record_id uuid NOT NULL,action text NOT NULL,before_data jsonb,after_data jsonb,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.loans,public.loan_payments,public.loan_audit FROM anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.loans TO authenticated;
GRANT SELECT,INSERT ON public.loan_payments TO authenticated;
GRANT SELECT ON public.loan_audit TO authenticated;
CREATE POLICY loans_read ON public.loans FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY loans_insert ON public.loans FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE POLICY loans_update ON public.loans FOR UPDATE TO authenticated USING(owner_user_id=auth.uid() AND public.is_commission_admin()) WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE POLICY loan_payments_read ON public.loan_payments FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY loan_payments_insert ON public.loan_payments FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE POLICY loan_audit_read ON public.loan_audit FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE FUNCTION public.guard_loan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.loans%ROWTYPE; capital numeric; interests numeric;
BEGIN
 IF auth.uid() IS NULL OR auth.uid()<>NEW.owner_user_id OR NOT public.is_commission_admin() THEN RAISE EXCEPTION 'Solo la cuenta administradora puede modificar préstamos'; END IF;
 IF TG_OP='UPDATE' AND (NEW.owner_user_id<>OLD.owner_user_id OR NEW.id<>OLD.id) THEN RAISE EXCEPTION 'No se puede cambiar la identidad del registro'; END IF;
 IF NEW.date>(now() AT TIME ZONE 'America/Guayaquil')::date THEN RAISE EXCEPTION 'Registre la fecha real del movimiento; no puede ser futura'; END IF;
 IF TG_TABLE_NAME='loan_payments' THEN
  SELECT * INTO l FROM public.loans WHERE id=NEW.loan_id AND owner_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND OR l.voided THEN RAISE EXCEPTION 'Préstamo no disponible o anulado'; END IF;
  IF NEW.date<l.date THEN RAISE EXCEPTION 'El abono no puede ser anterior al préstamo'; END IF;
  SELECT coalesce(sum(principal),0),coalesce(sum(interest),0) INTO capital,interests FROM public.loan_payments WHERE loan_id=l.id;
  IF NEW.principal>l.principal-capital OR NEW.interest>l.interest-interests THEN RAISE EXCEPTION 'El abono supera el saldo de capital o intereses'; END IF;
 ELSE
  IF TG_OP='UPDATE' THEN
   IF OLD.voided THEN RAISE EXCEPTION 'Un préstamo anulado conserva su historial y no puede editarse'; END IF;
   IF NEW.direction<>OLD.direction AND EXISTS(SELECT 1 FROM public.loan_payments WHERE loan_id=NEW.id) THEN RAISE EXCEPTION 'No se puede cambiar el tipo con abonos registrados'; END IF;
   IF EXISTS(SELECT 1 FROM public.loan_payments WHERE loan_id=NEW.id AND date<NEW.date) THEN RAISE EXCEPTION 'Existen abonos anteriores a esa fecha'; END IF;
  END IF;
  SELECT coalesce(sum(principal),0),coalesce(sum(interest),0) INTO capital,interests FROM public.loan_payments WHERE loan_id=NEW.id;
  IF NEW.principal<capital OR NEW.interest<interests THEN RAISE EXCEPTION 'Los importes no pueden ser menores a los abonos registrados'; END IF;
  IF NEW.voided AND length(trim(NEW.void_reason))=0 THEN RAISE EXCEPTION 'Indique el motivo de anulación'; END IF;
 END IF;
 INSERT INTO public.loan_audit(owner_user_id,actor_id,actor_email,entity,record_id,action,before_data,after_data) VALUES(auth.uid(),auth.uid(),auth.jwt()->>'email',TG_TABLE_NAME,NEW.id,TG_OP,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_loan() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER loan_guard BEFORE INSERT OR UPDATE ON public.loans FOR EACH ROW EXECUTE FUNCTION public.guard_loan();
CREATE TRIGGER loan_payment_guard BEFORE INSERT ON public.loan_payments FOR EACH ROW EXECUTE FUNCTION public.guard_loan();
CREATE FUNCTION public.register_loan_payment(entry jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE existing public.loan_payments%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_commission_admin() THEN RAISE EXCEPTION 'Se requiere administrador'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('loan-payment:'||auth.uid()::text,0));
 SELECT * INTO existing FROM public.loan_payments WHERE id=(entry->>'id')::uuid;
 IF FOUND THEN IF NOT(to_jsonb(existing) @> entry) THEN RAISE EXCEPTION 'La operación existe con otros datos'; END IF;RETURN to_jsonb(existing); END IF;
 INSERT INTO public.loan_payments(id,loan_id,date,principal,interest,note) VALUES((entry->>'id')::uuid,(entry->>'loan_id')::uuid,(entry->>'date')::date,(entry->>'principal')::numeric,(entry->>'interest')::numeric,coalesce(entry->>'note','')) RETURNING * INTO existing;
 RETURN to_jsonb(existing);
END $$;
REVOKE ALL ON FUNCTION public.register_loan_payment(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_loan_payment(jsonb) TO authenticated;
COMMIT;

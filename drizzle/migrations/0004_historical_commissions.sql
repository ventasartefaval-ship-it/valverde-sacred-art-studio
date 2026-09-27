-- Saldos históricos independientes. No carga comisiones ni modifica cobros existentes.
CREATE TABLE public.historical_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL DEFAULT auth.uid(),
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE RESTRICT,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  client_reference text NOT NULL DEFAULT '',
  work_reference text NOT NULL DEFAULT '',
  generated_on date NOT NULL,
  total numeric(14,2) NOT NULL CHECK (total > 0 AND total <> 'NaN'::numeric),
  opening_paid numeric(14,2) NOT NULL DEFAULT 0 CHECK (opening_paid >= 0 AND opening_paid <= total),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.historical_commissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.historical_commissions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.historical_commissions TO authenticated;
GRANT ALL ON public.historical_commissions TO service_role;
CREATE POLICY "own historical commission select" ON public.historical_commissions FOR SELECT TO authenticated USING (owner_user_id = auth.uid());
CREATE POLICY "own historical commission insert" ON public.historical_commissions FOR INSERT TO authenticated WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX historical_commissions_seller_idx ON public.historical_commissions (owner_user_id, seller_id);
ALTER TABLE public.commission_payments ADD COLUMN historical_commission_id uuid REFERENCES public.historical_commissions(id) ON DELETE RESTRICT;
ALTER TABLE public.commission_payments ADD CONSTRAINT commission_payment_one_origin CHECK (historical_commission_id IS NULL OR project_id IS NULL);
CREATE INDEX commission_payments_historical_idx ON public.commission_payments (historical_commission_id);

CREATE FUNCTION public.check_historical_commission() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_project public.projects%ROWTYPE; v_collected numeric; v_count bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.sellers WHERE id = NEW.seller_id AND owner_user_id = NEW.owner_user_id) THEN
    RAISE EXCEPTION 'El vendedor no está disponible.';
  END IF;
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients WHERE id = NEW.client_id AND owner_user_id = NEW.owner_user_id) THEN
    RAISE EXCEPTION 'El cliente no está disponible.';
  END IF;
  IF NEW.project_id IS NOT NULL THEN
    SELECT * INTO v_project FROM public.projects WHERE id = NEW.project_id AND owner_user_id = NEW.owner_user_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'El proyecto no está disponible.'; END IF;
    SELECT count(*), COALESCE(sum(amount),0) INTO v_count, v_collected FROM public.customer_payments WHERE project_id = NEW.project_id AND owner_user_id = NEW.owner_user_id;
    IF v_count = 0 THEN v_collected := v_project.advance; END IF;
    IF v_project.seller_id = NEW.seller_id AND round(v_collected * v_project.commission_rate / 100, 2) > 0 THEN
      RAISE EXCEPTION 'Esta obra ya tiene una comisión automática para este vendedor. No vuelva a registrarla como histórica.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER historical_commission_guard BEFORE INSERT ON public.historical_commissions FOR EACH ROW EXECUTE FUNCTION public.check_historical_commission();

CREATE FUNCTION public.check_commission_payment_balance() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_history public.historical_commissions%ROWTYPE; v_project public.projects%ROWTYPE; v_generated numeric; v_paid numeric; v_count bigint;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id OR NEW.seller_id IS DISTINCT FROM OLD.seller_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.historical_commission_id IS DISTINCT FROM OLD.historical_commission_id) THEN
    RAISE EXCEPTION 'No se puede cambiar el origen de un pago registrado.';
  END IF;
  IF NEW.historical_commission_id IS NOT NULL THEN
    IF NEW.project_id IS NOT NULL THEN RAISE EXCEPTION 'Seleccione un solo origen de comisión.'; END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('historical-payment:' || NEW.historical_commission_id::text, 0));
    SELECT * INTO v_history FROM public.historical_commissions WHERE id = NEW.historical_commission_id AND owner_user_id = NEW.owner_user_id;
    IF NOT FOUND OR v_history.seller_id <> NEW.seller_id THEN RAISE EXCEPTION 'La comisión histórica no corresponde al vendedor.'; END IF;
    v_generated := v_history.total - v_history.opening_paid;
    SELECT COALESCE(sum(amount),0) INTO v_paid FROM public.commission_payments WHERE historical_commission_id = NEW.historical_commission_id AND id <> NEW.id AND owner_user_id = NEW.owner_user_id;
  ELSE
    SELECT * INTO v_project FROM public.projects WHERE id = NEW.project_id AND owner_user_id = NEW.owner_user_id FOR UPDATE;
    IF NOT FOUND OR v_project.seller_id IS DISTINCT FROM NEW.seller_id THEN RAISE EXCEPTION 'La obra no corresponde al vendedor.'; END IF;
    SELECT count(*), COALESCE(sum(amount),0) INTO v_count, v_generated FROM public.customer_payments WHERE project_id = NEW.project_id AND owner_user_id = NEW.owner_user_id;
    IF v_count = 0 THEN v_generated := v_project.advance; END IF;
    v_generated := round(v_generated * v_project.commission_rate / 100, 2);
    SELECT COALESCE(sum(amount),0) INTO v_paid FROM public.commission_payments WHERE project_id = NEW.project_id AND historical_commission_id IS NULL AND id <> NEW.id AND owner_user_id = NEW.owner_user_id;
  END IF;
  IF NEW.amount > v_generated - v_paid THEN RAISE EXCEPTION 'El pago supera el saldo pendiente. Actualice los datos y revise el monto.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER commission_payment_balance_guard BEFORE INSERT OR UPDATE ON public.commission_payments FOR EACH ROW EXECUTE FUNCTION public.check_commission_payment_balance();

-- UUID por operación: un reintento con el mismo contenido nunca genera dos registros.
CREATE FUNCTION public.register_historical_commission(p_entry jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_row public.historical_commissions%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Debe iniciar sesión.'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('commissions:' || v_user::text, 0));
  SELECT * INTO v_row FROM public.historical_commissions WHERE id = (p_entry->>'id')::uuid AND owner_user_id = v_user;
  IF FOUND THEN
    IF NOT (pg_catalog.to_jsonb(v_row) @> p_entry) THEN RAISE EXCEPTION 'El registro ya existe con otros datos.'; END IF;
    RETURN pg_catalog.to_jsonb(v_row);
  END IF;
  INSERT INTO public.historical_commissions (id, owner_user_id, seller_id, client_id, project_id, client_reference, work_reference, generated_on, total, opening_paid, notes)
  VALUES ((p_entry->>'id')::uuid, v_user, (p_entry->>'seller_id')::uuid, (p_entry->>'client_id')::uuid, (p_entry->>'project_id')::uuid, COALESCE(p_entry->>'client_reference',''), COALESCE(p_entry->>'work_reference',''), (p_entry->>'generated_on')::date, (p_entry->>'total')::numeric, (p_entry->>'opening_paid')::numeric, COALESCE(p_entry->>'notes','')) RETURNING * INTO v_row;
  RETURN pg_catalog.to_jsonb(v_row);
END $$;
CREATE FUNCTION public.register_commission_payment(p_payment jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_row public.commission_payments%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Debe iniciar sesión.'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('commissions:' || v_user::text, 0));
  SELECT * INTO v_row FROM public.commission_payments WHERE id = (p_payment->>'id')::uuid AND owner_user_id = v_user;
  IF FOUND THEN
    IF NOT (pg_catalog.to_jsonb(v_row) @> p_payment) THEN RAISE EXCEPTION 'El pago ya existe con otros datos.'; END IF;
    RETURN pg_catalog.to_jsonb(v_row);
  END IF;
  INSERT INTO public.commission_payments (id, owner_user_id, seller_id, project_id, historical_commission_id, date, amount, method, note)
  VALUES ((p_payment->>'id')::uuid, v_user, (p_payment->>'seller_id')::uuid, (p_payment->>'project_id')::uuid, (p_payment->>'historical_commission_id')::uuid, (p_payment->>'date')::date, (p_payment->>'amount')::numeric, p_payment->>'method', COALESCE(p_payment->>'note','')) RETURNING * INTO v_row;
  RETURN pg_catalog.to_jsonb(v_row);
END $$;
REVOKE ALL ON FUNCTION public.register_historical_commission(jsonb), public.register_commission_payment(jsonb), public.check_historical_commission(), public.check_commission_payment_balance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_historical_commission(jsonb), public.register_commission_payment(jsonb) TO authenticated;

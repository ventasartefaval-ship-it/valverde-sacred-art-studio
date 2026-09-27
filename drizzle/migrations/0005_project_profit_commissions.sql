-- Los registros existentes reciben la regla anterior como metadato; no se actualizan
-- precios, fechas, costos, porcentajes, pagos ni comisiones históricas manuales.
ALTER TABLE public.projects ADD COLUMN commission_basis text NOT NULL DEFAULT 'collections'
  CHECK (commission_basis IN ('collections', 'profit'));
ALTER TABLE public.projects ALTER COLUMN commission_basis SET DEFAULT 'profit';

CREATE FUNCTION public.preserve_project_commission_basis() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.commission_basis IS DISTINCT FROM OLD.commission_basis THEN
    RAISE EXCEPTION 'La regla de comisión de un proyecto existente no puede cambiarse.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER preserve_project_commission_basis BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.preserve_project_commission_basis();

-- Misma base de costos que Rentabilidad, excluyendo la propia comisión.
CREATE FUNCTION public.project_commission_generated(p_project_id uuid) RETURNS numeric
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  p public.projects%ROWTYPE;
  v_collected numeric; v_count bigint;
  v_expenses numeric; v_labor numeric; v_mold numeric;
BEGIN
  SELECT * INTO p FROM public.projects WHERE id = p_project_id AND owner_user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'El proyecto no está disponible.'; END IF;
  IF p.commission_basis = 'collections' THEN
    SELECT count(*), COALESCE(sum(amount),0) INTO v_count, v_collected FROM public.customer_payments WHERE project_id=p.id AND owner_user_id=p.owner_user_id;
    IF v_count=0 THEN v_collected := p.advance; END IF;
    RETURN round(v_collected * p.commission_rate / 100, 2);
  END IF;
  SELECT COALESCE(sum(amount),0) INTO v_expenses FROM public.cost_entries WHERE project_id=p.id AND owner_user_id=p.owner_user_id;
  SELECT COALESCE(sum(amount),0) INTO v_labor FROM public.labor_entries WHERE project_id=p.id AND owner_user_id=p.owner_user_id;
  SELECT CASE WHEN estimated_copies > 0 THEN cost / estimated_copies ELSE 0 END INTO v_mold FROM public.molds WHERE id=p.mold_id AND owner_user_id=p.owner_user_id;
  RETURN round(GREATEST(p.price - (v_expenses + v_labor) * 1.12 - COALESCE(v_mold,0), 0) * p.commission_rate / 100, 2);
END $$;
REVOKE ALL ON FUNCTION public.project_commission_generated(uuid), public.preserve_project_commission_basis() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_commission_generated(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.check_historical_commission() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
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
    IF v_project.seller_id = NEW.seller_id AND public.project_commission_generated(v_project.id) > 0 THEN
      RAISE EXCEPTION 'Esta obra ya tiene una comisión automática para este vendedor. No vuelva a registrarla como histórica.';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.check_commission_payment_balance() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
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
    v_generated := public.project_commission_generated(v_project.id);
    SELECT COALESCE(sum(amount),0) INTO v_paid FROM public.commission_payments WHERE project_id = NEW.project_id AND historical_commission_id IS NULL AND id <> NEW.id AND owner_user_id = NEW.owner_user_id;
  END IF;
  IF NEW.amount > v_generated - v_paid THEN RAISE EXCEPTION 'El pago supera el saldo pendiente. Actualice los datos y revise el monto.'; END IF;
  RETURN NEW;
END $$;

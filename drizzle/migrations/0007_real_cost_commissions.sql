-- Solo cambia la función de cálculo; no actualiza registros.
CREATE OR REPLACE FUNCTION public.project_commission_generated(p_project_id uuid) RETURNS numeric
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  p public.projects%ROWTYPE;
  v_collected numeric; v_count bigint;
  v_expenses numeric; v_labor numeric; v_mold numeric; v_cost numeric;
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
  v_cost := (v_expenses + v_labor) + COALESCE(v_mold,0);
  IF NOT EXISTS (SELECT 1 FROM public.cost_entries WHERE project_id=p.id AND owner_user_id=p.owner_user_id)
    AND NOT EXISTS (SELECT 1 FROM public.labor_entries WHERE project_id=p.id AND owner_user_id=p.owner_user_id)
    AND COALESCE(v_mold,0) <= 0 THEN
    RETURN 0; -- Pendiente de costos reales, no genera saldo pagable.
  END IF;
  RETURN round(GREATEST(p.price - v_cost, 0) * p.commission_rate / 100, 2);
END $$;

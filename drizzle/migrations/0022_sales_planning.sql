BEGIN;
CREATE TABLE public.sales_dates(project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,owner_user_id uuid NOT NULL DEFAULT auth.uid(),sale_date date NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.sales_targets(owner_user_id uuid NOT NULL DEFAULT auth.uid(),month date NOT NULL CHECK(extract(day FROM month)=1),amount numeric(14,2) NOT NULL CHECK(amount>0 AND amount<1000000000000),updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(owner_user_id,month));
CREATE TABLE public.sales_planning_audit(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_user_id uuid NOT NULL,actor_id uuid NOT NULL,actor_email text,entity text NOT NULL,action text NOT NULL,before_data jsonb,after_data jsonb,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.sales_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_planning_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_dates,public.sales_targets,public.sales_planning_audit FROM anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.sales_dates,public.sales_targets TO authenticated;
GRANT SELECT ON public.sales_planning_audit TO authenticated;
CREATE POLICY sales_dates_read ON public.sales_dates FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY sales_dates_insert ON public.sales_dates FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE POLICY sales_dates_update ON public.sales_dates FOR UPDATE TO authenticated USING(owner_user_id=auth.uid() AND public.is_commission_admin()) WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE POLICY sales_targets_read ON public.sales_targets FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY sales_targets_insert ON public.sales_targets FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE POLICY sales_targets_update ON public.sales_targets FOR UPDATE TO authenticated USING(owner_user_id=auth.uid() AND public.is_commission_admin()) WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE POLICY sales_planning_audit_read ON public.sales_planning_audit FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE FUNCTION public.guard_sales_planning() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NEW.owner_user_id<>auth.uid() OR NOT public.is_commission_admin() THEN RAISE EXCEPTION 'Se requiere la cuenta administradora para registrar fechas de venta y metas'; END IF;
 IF TG_OP='UPDATE' AND NEW.owner_user_id<>OLD.owner_user_id THEN RAISE EXCEPTION 'No se puede cambiar el propietario'; END IF;
 IF TG_TABLE_NAME='sales_dates' THEN
  IF TG_OP='UPDATE' AND NEW.project_id<>OLD.project_id THEN RAISE EXCEPTION 'No se puede cambiar el proyecto de una fecha registrada'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.projects WHERE id=NEW.project_id AND owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'Seleccione un proyecto de su cuenta'; END IF;
  IF NEW.sale_date>(now() AT TIME ZONE 'America/Guayaquil')::date THEN RAISE EXCEPTION 'La fecha real de venta no puede ser futura'; END IF;
 ELSE
  IF TG_OP='UPDATE' AND NEW.month<>OLD.month THEN RAISE EXCEPTION 'Registre la meta del otro mes por separado'; END IF;
 END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_sales_planning() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sales_dates_guard BEFORE INSERT OR UPDATE ON public.sales_dates FOR EACH ROW EXECUTE FUNCTION public.guard_sales_planning();
CREATE TRIGGER sales_targets_guard BEFORE INSERT OR UPDATE ON public.sales_targets FOR EACH ROW EXECUTE FUNCTION public.guard_sales_planning();
CREATE FUNCTION public.audit_sales_planning() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.sales_planning_audit(owner_user_id,actor_id,actor_email,entity,action,before_data,after_data) VALUES(auth.uid(),auth.uid(),auth.jwt()->>'email',TG_TABLE_NAME,TG_OP,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.audit_sales_planning() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sales_dates_audit AFTER INSERT OR UPDATE ON public.sales_dates FOR EACH ROW EXECUTE FUNCTION public.audit_sales_planning();
CREATE TRIGGER sales_targets_audit AFTER INSERT OR UPDATE ON public.sales_targets FOR EACH ROW EXECUTE FUNCTION public.audit_sales_planning();
CREATE FUNCTION public.save_sale_schedule(p_project uuid,p_sale_date date,p_promised_date date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_commission_admin() THEN RAISE EXCEPTION 'Se requiere administrador'; END IF;
 PERFORM 1 FROM public.projects WHERE id=p_project AND owner_user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Proyecto no disponible'; END IF;
 IF p_promised_date IS NOT NULL AND p_promised_date<p_sale_date THEN RAISE EXCEPTION 'La entrega prometida no puede ser anterior a la venta'; END IF;
 INSERT INTO public.sales_dates(project_id,sale_date) VALUES(p_project,p_sale_date) ON CONFLICT(project_id) DO UPDATE SET sale_date=excluded.sale_date;
 IF p_promised_date IS NOT NULL THEN
  INSERT INTO public.sales_planning_audit(owner_user_id,actor_id,actor_email,entity,action,before_data,after_data) SELECT auth.uid(),auth.uid(),auth.jwt()->>'email','project_promised_date','UPDATE',jsonb_build_object('project_id',id,'promised_date',promised_date),jsonb_build_object('project_id',id,'promised_date',p_promised_date) FROM public.projects WHERE id=p_project AND owner_user_id=auth.uid();
  UPDATE public.projects SET promised_date=p_promised_date WHERE id=p_project AND owner_user_id=auth.uid();
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_sale_schedule(uuid,date,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_sale_schedule(uuid,date,date) TO authenticated;
COMMIT;

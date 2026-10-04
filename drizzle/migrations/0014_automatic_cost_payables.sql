BEGIN;
-- Existing costs remain unconfirmed; only new records opt in automatically.
ALTER TABLE public.cost_entries ADD COLUMN payable_auto boolean NOT NULL DEFAULT false;
ALTER TABLE public.labor_entries ADD COLUMN payable_auto boolean NOT NULL DEFAULT false;
ALTER TABLE public.cost_entries ALTER COLUMN payable_auto SET DEFAULT true;
ALTER TABLE public.labor_entries ALTER COLUMN payable_auto SET DEFAULT true;
ALTER TABLE public.supplier_purchases ADD COLUMN source_cost_id uuid REFERENCES public.cost_entries(id);
ALTER TABLE public.supplier_purchases ADD COLUMN source_labor_id uuid REFERENCES public.labor_entries(id);
ALTER TABLE public.supplier_purchases ADD CONSTRAINT payable_one_source CHECK (source_cost_id IS NULL OR source_labor_id IS NULL);
CREATE UNIQUE INDEX payable_source_cost ON public.supplier_purchases(source_cost_id) WHERE source_cost_id IS NOT NULL;
CREATE UNIQUE INDEX payable_source_labor ON public.supplier_purchases(source_labor_id) WHERE source_labor_id IS NOT NULL;

CREATE FUNCTION public.sync_cost_payable(p_kind text,p_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE r jsonb; creditor text; creditor_id uuid; linked public.supplier_purchases; matches integer; result uuid; src_owner uuid; src_project uuid; src_amount numeric; src_date date; src_concept text;
BEGIN
 IF p_kind='cost' THEN SELECT to_jsonb(c) INTO r FROM public.cost_entries c WHERE id=p_id FOR UPDATE;
 ELSIF p_kind='labor' THEN SELECT to_jsonb(l) INTO r FROM public.labor_entries l WHERE id=p_id FOR UPDATE;
 ELSE RAISE EXCEPTION 'Origen inválido'; END IF;
 IF r IS NULL OR (r->>'owner_user_id')::uuid IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Registro no disponible'; END IF;
 IF NOT (r->>'payable_auto')::boolean THEN RETURN NULL; END IF;
 src_owner:=(r->>'owner_user_id')::uuid; src_project:=(r->>'project_id')::uuid; src_amount:=(r->>'amount')::numeric; src_date:=(r->>'date')::date;
 creditor:=trim(CASE WHEN p_kind='cost' THEN r->>'supplier' ELSE r->>'person' END);
 src_concept:=CASE WHEN p_kind='cost' THEN r->>'concept' ELSE 'Mano de obra · '||coalesce(r->>'role','') END;
 SELECT * INTO linked FROM public.supplier_purchases WHERE (p_kind='cost' AND source_cost_id=p_id) OR (p_kind='labor' AND source_labor_id=p_id) FOR UPDATE;
 IF linked.id IS NULL AND (creditor='' OR src_amount<=0) THEN RETURN NULL; END IF;
 IF creditor='' OR src_amount<0 THEN RAISE EXCEPTION 'Conserve la persona o proveedor del costo vinculado'; END IF;
 IF linked.id IS NOT NULL AND src_amount<linked.paid THEN RAISE EXCEPTION 'El costo no puede ser menor que los pagos registrados'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(src_owner::text||lower(creditor),0));
 SELECT count(*),min(id::text)::uuid INTO matches,creditor_id FROM public.suppliers WHERE owner_user_id=src_owner AND (lower(trim(name))=lower(creditor) OR lower(trim(company))=lower(creditor));
 IF matches>1 THEN RAISE EXCEPTION 'Hay varios proveedores con ese nombre. Utilice un nombre único'; END IF;
 IF creditor_id IS NULL THEN INSERT INTO public.suppliers(owner_user_id,name,company) VALUES(src_owner,creditor,'') RETURNING id INTO creditor_id; END IF;
 IF linked.id IS NOT NULL THEN
   IF linked.supplier_id IS DISTINCT FROM creditor_id AND linked.paid>0 THEN RAISE EXCEPTION 'No se puede cambiar el acreedor de una cuenta con pagos'; END IF;
   UPDATE public.supplier_purchases SET supplier_id=creditor_id,project_id=src_project,date=src_date,concept=src_concept,total=src_amount WHERE id=linked.id;
   RETURN linked.id;
 END IF;
 IF EXISTS(SELECT 1 FROM public.supplier_purchases WHERE owner_user_id=src_owner AND supplier_id=creditor_id AND project_id IS NOT DISTINCT FROM src_project AND total=src_amount AND source_cost_id IS NULL AND source_labor_id IS NULL) THEN
   RAISE EXCEPTION 'Ya existe una cuenta manual del mismo proveedor, proyecto e importe. Vincúlela antes de crear otra';
 END IF;
 INSERT INTO public.supplier_purchases(owner_user_id,supplier_id,project_id,date,concept,total,paid,source_cost_id,source_labor_id)
 VALUES(src_owner,creditor_id,src_project,src_date,src_concept,src_amount,0,CASE WHEN p_kind='cost' THEN p_id END,CASE WHEN p_kind='labor' THEN p_id END) RETURNING id INTO result;
 RETURN result;
END $$;
CREATE FUNCTION public.cost_payable_changed() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF EXISTS(SELECT 1 FROM public.supplier_purchases WHERE (source_cost_id=OLD.id OR source_labor_id=OLD.id) AND paid>0) THEN RAISE EXCEPTION 'No se puede eliminar un costo con pagos registrados'; END IF;
  DELETE FROM public.supplier_purchases WHERE source_cost_id=OLD.id OR source_labor_id=OLD.id;
  RETURN OLD;
 END IF;
 PERFORM public.sync_cost_payable(CASE WHEN TG_TABLE_NAME='cost_entries' THEN 'cost' ELSE 'labor' END,NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER cost_to_payable AFTER INSERT OR UPDATE OF amount,supplier,project_id,date,concept,payable_auto ON public.cost_entries FOR EACH ROW EXECUTE FUNCTION public.cost_payable_changed();
CREATE TRIGGER labor_to_payable AFTER INSERT OR UPDATE OF amount,person,project_id,date,role,payable_auto ON public.labor_entries FOR EACH ROW EXECUTE FUNCTION public.cost_payable_changed();
CREATE TRIGGER cost_payable_delete BEFORE DELETE ON public.cost_entries FOR EACH ROW EXECUTE FUNCTION public.cost_payable_changed();
CREATE TRIGGER labor_payable_delete BEFORE DELETE ON public.labor_entries FOR EACH ROW EXECUTE FUNCTION public.cost_payable_changed();

CREATE FUNCTION public.guard_linked_payable() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE src jsonb;
BEGIN
 IF TG_OP='DELETE' THEN
  -- Source deletion removes an unpaid account through its own trigger.
  IF (OLD.source_cost_id IS NOT NULL OR OLD.source_labor_id IS NOT NULL) AND pg_trigger_depth()<2 THEN RAISE EXCEPTION 'Elimine el costo de origen, no su cuenta vinculada'; END IF;
  RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' AND (NEW.source_cost_id IS DISTINCT FROM OLD.source_cost_id OR NEW.source_labor_id IS DISTINCT FROM OLD.source_labor_id) THEN RAISE EXCEPTION 'El vínculo de origen no puede modificarse'; END IF;
 IF NEW.source_cost_id IS NOT NULL THEN SELECT to_jsonb(c) INTO src FROM public.cost_entries c WHERE id=NEW.source_cost_id;
 ELSIF NEW.source_labor_id IS NOT NULL THEN SELECT to_jsonb(l) INTO src FROM public.labor_entries l WHERE id=NEW.source_labor_id;
 ELSE RETURN NEW; END IF;
 IF src IS NULL OR (src->>'owner_user_id')::uuid IS DISTINCT FROM auth.uid() OR NEW.owner_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Origen no disponible'; END IF;
 IF NEW.total IS DISTINCT FROM (src->>'amount')::numeric OR NEW.project_id IS DISTINCT FROM (src->>'project_id')::uuid THEN RAISE EXCEPTION 'Modifique el importe o proyecto desde el costo de origen'; END IF;
 IF TG_OP='UPDATE' AND pg_trigger_depth()<2 AND (NEW.supplier_id IS DISTINCT FROM OLD.supplier_id OR NEW.concept IS DISTINCT FROM OLD.concept OR NEW.date IS DISTINCT FROM OLD.date) THEN RAISE EXCEPTION 'Modifique los datos vinculados desde el costo de origen'; END IF;
 IF NEW.paid>NEW.total THEN RAISE EXCEPTION 'El pago no puede superar el costo'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_linked_payable BEFORE INSERT OR UPDATE OR DELETE ON public.supplier_purchases FOR EACH ROW EXECUTE FUNCTION public.guard_linked_payable();
REVOKE ALL ON FUNCTION public.sync_cost_payable(text,uuid),public.cost_payable_changed(),public.guard_linked_payable() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sync_cost_payable(text,uuid),public.cost_payable_changed(),public.guard_linked_payable() TO authenticated;
CREATE FUNCTION public.protect_payable_supplier() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.supplier_purchases WHERE supplier_id=OLD.id AND (source_cost_id IS NOT NULL OR source_labor_id IS NOT NULL)) THEN RAISE EXCEPTION 'El proveedor tiene cuentas vinculadas a costos; no se puede eliminar'; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER protect_payable_supplier BEFORE DELETE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.protect_payable_supplier();
REVOKE ALL ON FUNCTION public.protect_payable_supplier() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.protect_payable_supplier() TO authenticated;
COMMIT;

-- Additive project management. Apply only after backup and authorized release.
BEGIN;
ALTER TABLE public.projects
 ADD COLUMN project_kind text CHECK (project_kind IN ('commission','own')),
 ADD COLUMN sketch_requirement text CHECK (sketch_requirement IN ('required','not_applicable')),
 ADD COLUMN sketch_justification text NOT NULL DEFAULT '',
 ADD COLUMN quality_checks jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(quality_checks)='array'),
 ADD COLUMN critical_documents jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(critical_documents)='array'),
 ADD CONSTRAINT project_sketch_justification CHECK (sketch_requirement IS DISTINCT FROM 'not_applicable' OR length(trim(sketch_justification))>0);
ALTER TABLE public.projects ALTER COLUMN project_kind SET DEFAULT 'commission', ALTER COLUMN sketch_requirement SET DEFAULT 'required';
ALTER TABLE public.production_steps
 ADD COLUMN progress_percent numeric(5,2) CHECK(progress_percent BETWEEN 0 AND 100),
 ADD COLUMN start_date date,
 ADD COLUMN description text NOT NULL DEFAULT '',
 ADD COLUMN materials text NOT NULL DEFAULT '',
 ADD COLUMN estimated_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK(estimated_cost>=0),
 ADD COLUMN mandatory boolean NOT NULL DEFAULT false,
 ADD COLUMN definitive boolean NOT NULL DEFAULT false;
ALTER TABLE public.production_steps ALTER COLUMN definitive DROP NOT NULL, ALTER COLUMN definitive SET DEFAULT NULL, ALTER COLUMN mandatory DROP NOT NULL, ALTER COLUMN mandatory SET DEFAULT NULL;
ALTER TABLE public.cost_entries ADD COLUMN production_step_id uuid REFERENCES public.production_steps(id) ON DELETE RESTRICT;
ALTER TABLE public.labor_entries ADD COLUMN production_step_id uuid REFERENCES public.production_steps(id) ON DELETE RESTRICT;
ALTER TABLE public.work_photos ADD COLUMN content_hash text CHECK(content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$');
CREATE UNIQUE INDEX work_photo_content ON public.work_photos(owner_user_id,entity_kind,entity_id,content_hash) WHERE deleted_at IS NULL AND content_hash IS NOT NULL;
CREATE TABLE public.project_sketches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE RESTRICT,
 version integer NOT NULL CHECK(version>0), photo_id uuid NOT NULL REFERENCES public.work_photos(id) ON DELETE RESTRICT,
 client_id uuid REFERENCES public.clients(id) ON DELETE RESTRICT,
 approved_at timestamptz, acceptance text CHECK(acceptance IN ('Documento firmado','WhatsApp','Correo electrónico')),
 evidence_document_id uuid REFERENCES public.documents(id) ON DELETE RESTRICT,
 evidence_photo_id uuid REFERENCES public.work_photos(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(project_id,version),
 CHECK ((approved_at IS NULL AND client_id IS NULL AND acceptance IS NULL AND evidence_document_id IS NULL AND evidence_photo_id IS NULL)
 OR (approved_at IS NOT NULL AND client_id IS NOT NULL AND acceptance IS NOT NULL AND (evidence_document_id IS NOT NULL OR evidence_photo_id IS NOT NULL)))
);
CREATE TABLE public.artwork_stock (
 project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE RESTRICT,
 owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 state text NOT NULL CHECK(state IN ('Terminada','Disponible','Reservada','Vendida')),
 cost_at_entry numeric(14,2) NOT NULL CHECK(cost_at_entry>=0),
 buyer_id uuid REFERENCES public.clients(id) ON DELETE RESTRICT,
 sale_price numeric(14,2) CHECK(sale_price>0), sold_at date,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(state<>'Vendida' OR (buyer_id IS NOT NULL AND sale_price IS NOT NULL AND sold_at IS NOT NULL))
);
CREATE TABLE public.project_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 project_id uuid NOT NULL, action text NOT NULL, before_data jsonb, after_data jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.project_sketches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artwork_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_audit ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON public.project_sketches TO authenticated;
GRANT SELECT ON public.artwork_stock,public.project_audit TO authenticated;
GRANT ALL ON public.project_sketches,public.artwork_stock,public.project_audit TO service_role;
CREATE POLICY sketches_owner ON public.project_sketches FOR ALL TO authenticated USING(owner_user_id=auth.uid()) WITH CHECK(owner_user_id=auth.uid());
CREATE POLICY artwork_owner ON public.artwork_stock FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY audit_owner ON public.project_audit FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE FUNCTION public.validate_project_sketch() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.projects%ROWTYPE;
BEGIN
 SELECT * INTO p FROM public.projects WHERE id=NEW.project_id AND owner_user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND OR NEW.owner_user_id<>auth.uid() THEN RAISE EXCEPTION 'Proyecto no disponible'; END IF;
 IF TG_OP='UPDATE' AND (OLD.approved_at IS NOT NULL OR (NEW.id,NEW.owner_user_id,NEW.project_id,NEW.version,NEW.photo_id,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.owner_user_id,OLD.project_id,OLD.version,OLD.photo_id,OLD.created_at)) THEN RAISE EXCEPTION 'Conserve la versión anterior y registre una nueva'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.work_photos WHERE id=NEW.photo_id AND entity_kind='project' AND entity_id=NEW.project_id AND owner_user_id=auth.uid() AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Seleccione una fotografía de este proyecto'; END IF;
 IF NEW.approved_at IS NOT NULL THEN
  IF NEW.client_id IS DISTINCT FROM p.client_id OR NOT EXISTS(SELECT 1 FROM public.clients WHERE id=NEW.client_id AND owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'La aprobación debe corresponder al cliente del proyecto'; END IF;
  IF NEW.approved_at>now() THEN RAISE EXCEPTION 'La aprobación no puede estar en el futuro'; END IF;
  IF NEW.evidence_document_id IS NOT NULL THEN
   PERFORM 1 FROM public.documents WHERE id=NEW.evidence_document_id AND owner_user_id=auth.uid() AND path IS NOT NULL AND deleted_at IS NULL AND project_id=NEW.project_id FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Vincule el documento original de evidencia al proyecto'; END IF;
  END IF;
  IF NEW.evidence_photo_id IS NOT NULL THEN
   IF NEW.evidence_photo_id=NEW.photo_id THEN RAISE EXCEPTION 'El boceto no es evidencia de aceptación'; END IF;
   PERFORM 1 FROM public.work_photos WHERE id=NEW.evidence_photo_id AND owner_user_id=auth.uid() AND entity_kind='project' AND entity_id=NEW.project_id AND deleted_at IS NULL FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Evidencia fotográfica no disponible'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sketch_validation BEFORE INSERT OR UPDATE ON public.project_sketches FOR EACH ROW EXECUTE FUNCTION public.validate_project_sketch();
CREATE FUNCTION public.new_project_sketch(p_project uuid,p_photo uuid) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result uuid;
BEGIN
 PERFORM 1 FROM public.projects WHERE id=p_project AND owner_user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Proyecto no disponible'; END IF;
 INSERT INTO public.project_sketches(project_id,version,photo_id)
 SELECT p_project,coalesce(max(version),0)+1,p_photo FROM public.project_sketches WHERE project_id=p_project RETURNING id INTO result;
 RETURN result;
END $$;
CREATE FUNCTION public.project_sketch_approved(p_project uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce((SELECT s.approved_at IS NOT NULL AND s.client_id=p.client_id FROM public.project_sketches s JOIN public.projects p ON p.id=s.project_id WHERE s.project_id=p_project AND s.owner_user_id=auth.uid() ORDER BY s.version DESC LIMIT 1),false)
$$;
CREATE FUNCTION public.protect_sketch_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='work_photos' THEN
 IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at AND EXISTS(SELECT 1 FROM public.project_sketches WHERE photo_id=OLD.id OR evidence_photo_id=OLD.id) THEN RAISE EXCEPTION 'Fotografía vinculada a un boceto; conserve su historial'; END IF;
 ELSE
 IF (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at OR NEW.project_id IS DISTINCT FROM OLD.project_id) AND EXISTS(SELECT 1 FROM public.project_sketches WHERE evidence_document_id=OLD.id) THEN RAISE EXCEPTION 'Conserve el documento de aprobación y su vínculo'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER photo_sketch_protection BEFORE UPDATE ON public.work_photos FOR EACH ROW EXECUTE FUNCTION public.protect_sketch_evidence();
CREATE TRIGGER document_sketch_protection BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.protect_sketch_evidence();
CREATE FUNCTION public.validate_production_links() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.projects%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME IN ('cost_entries','labor_entries') THEN
  IF NEW.production_step_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.production_steps s WHERE s.id=NEW.production_step_id AND s.project_id=NEW.project_id AND s.owner_user_id=NEW.owner_user_id AND s.owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'La orden no pertenece al proyecto'; END IF;
 ELSE
  SELECT * INTO p FROM public.projects WHERE id=NEW.project_id AND owner_user_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Proyecto no disponible'; END IF;
  IF TG_OP='INSERT' THEN
   NEW.definitive:=coalesce(NEW.definitive,NEW.name !~* 'Diseño|Boceto|Aprobación|Diagnóstico|Elaboración del arte');
   NEW.mandatory:=coalesce(NEW.mandatory,NEW.name ~* 'Refuerzo|Uniones|Resane|Lijado|Secado|Acabado|Control|Protección');
   NEW.start_date:=coalesce(NEW.start_date,p.start_date);
  END IF;
  IF NEW.definitive AND NEW.status IN ('En proceso','Terminada') AND p.sketch_requirement IS NULL THEN RAISE EXCEPTION 'Defina si la obra requiere aprobación de boceto'; END IF;
  IF NEW.definitive AND NEW.status IN ('En proceso','Terminada') AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status OR OLD.definitive IS DISTINCT FROM NEW.definitive) AND p.sketch_requirement='required' AND NOT public.project_sketch_approved(p.id) THEN RAISE EXCEPTION 'ATENCIÓN: BOCETO SIN APROBAR'; END IF;
  IF NEW.start_date IS NOT NULL AND NEW.planned_date<NEW.start_date THEN RAISE EXCEPTION 'La fecha prevista no puede preceder al inicio'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cost_production_link BEFORE INSERT OR UPDATE ON public.cost_entries FOR EACH ROW EXECUTE FUNCTION public.validate_production_links();
CREATE TRIGGER labor_production_link BEFORE INSERT OR UPDATE ON public.labor_entries FOR EACH ROW EXECUTE FUNCTION public.validate_production_links();
CREATE TRIGGER step_approval_gate BEFORE INSERT OR UPDATE ON public.production_steps FOR EACH ROW EXECUTE FUNCTION public.validate_production_links();
CREATE FUNCTION public.audit_project_management() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE pid uuid;
BEGIN
 IF TG_TABLE_NAME='projects' THEN pid:=NEW.id; ELSE pid:=NEW.project_id; END IF;
 IF TG_TABLE_NAME='projects' AND TG_OP='UPDATE' THEN
 IF (NEW.project_kind,NEW.sketch_requirement,NEW.sketch_justification,NEW.quality_checks,NEW.critical_documents) IS NOT DISTINCT FROM (OLD.project_kind,OLD.sketch_requirement,OLD.sketch_justification,OLD.quality_checks,OLD.critical_documents) THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO public.project_audit(owner_user_id,project_id,action,before_data,after_data) VALUES(NEW.owner_user_id,pid,TG_TABLE_NAME||':'||TG_OP,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW));
 RETURN NEW;
END $$;
CREATE TRIGGER project_management_audit AFTER INSERT OR UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.audit_project_management();
CREATE TRIGGER sketch_audit AFTER INSERT OR UPDATE ON public.project_sketches FOR EACH ROW EXECUTE FUNCTION public.audit_project_management();
CREATE TRIGGER artwork_audit AFTER INSERT OR UPDATE ON public.artwork_stock FOR EACH ROW EXECUTE FUNCTION public.audit_project_management();
CREATE FUNCTION public.project_quality_complete(p_project uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.projects%ROWTYPE; required jsonb;
BEGIN
 SELECT * INTO p FROM public.projects WHERE id=p_project AND owner_user_id=auth.uid();
 IF NOT FOUND THEN RETURN false; END IF;
 CASE p.work_type
 WHEN 'Escultura' THEN required:='["Medidas y materiales revisados","Refuerzo estructural con resina y fibra","Uniones, rebabas y poros revisados","Resane y lijado antes de pintar","Acabados verificados","Control de calidad antes de entregar"]';
 WHEN 'Óleo sobre lienzo o tabla' THEN required:='["Soporte y medidas revisados","Secado verificado antes de barnizar","Barnizado y acabados verificados","Control de calidad antes de entregar"]';
 WHEN 'Mural' THEN required:='["Superficie y medidas revisadas","Materiales adecuados al espacio","Acabados y protección verificados","Control de calidad antes de entregar"]';
 WHEN 'Vitral' THEN required:='["Medidas y materiales revisados","Uniones y montaje verificados","Control de calidad antes de entregar"]';
 WHEN 'Paneles de vidrio' THEN required:='["Medidas y materiales revisados","Montaje y seguridad verificados","Control de calidad antes de entregar"]';
 WHEN 'Restauración' THEN required:='["Diagnóstico y materiales revisados","Tratamiento y acabados documentados","Control de calidad antes de entregar"]';
 ELSE required:='["Medidas y materiales revisados","Acabados verificados","Control de calidad antes de entregar"]'; END CASE;
 RETURN p.quality_checks @> required AND NOT EXISTS(SELECT 1 FROM public.production_steps WHERE project_id=p.id AND mandatory AND status<>'Terminada');
END $$;
CREATE FUNCTION public.guard_project_lifecycle() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.work_type IS DISTINCT FROM OLD.work_type THEN NEW.quality_checks:='[]'; END IF;
 IF EXISTS(SELECT 1 FROM public.artwork_stock WHERE project_id=NEW.id AND state='Vendida') AND (NEW.project_kind IS DISTINCT FROM 'own' OR NEW.price IS DISTINCT FROM OLD.price OR NEW.client_id IS DISTINCT FROM OLD.client_id) THEN RAISE EXCEPTION 'Conserve los datos de la venta registrada en Inventario'; END IF;
 IF NEW.phase IS DISTINCT FROM OLD.phase AND NEW.phase='Producción' AND NEW.sketch_requirement='required' AND NOT public.project_sketch_approved(NEW.id) THEN RAISE EXCEPTION 'ATENCIÓN: BOCETO SIN APROBAR'; END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status='Entregado' AND NEW.project_kind IS NOT NULL AND NOT public.project_quality_complete(NEW.id) THEN RAISE EXCEPTION 'Complete el control de calidad y las etapas obligatorias'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER project_lifecycle_guard BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.guard_project_lifecycle();
REVOKE ALL ON FUNCTION public.project_quality_complete(uuid),public.guard_project_lifecycle() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.project_quality_complete(uuid) TO authenticated;
CREATE FUNCTION public.manage_artwork(p_project uuid,p_state text,p_buyer uuid DEFAULT NULL,p_price numeric DEFAULT NULL,p_date date DEFAULT NULL,p_expected timestamptz DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.projects%ROWTYPE; stock public.artwork_stock%ROWTYPE; cost numeric;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicie sesión'; END IF;
 SELECT * INTO p FROM public.projects WHERE id=p_project AND owner_user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND OR p.project_kind IS DISTINCT FROM 'own' THEN RAISE EXCEPTION 'Seleccione un proyecto de producción propia'; END IF;
 IF p_state NOT IN ('Terminada','Disponible','Reservada','Vendida') THEN RAISE EXCEPTION 'Estado inválido'; END IF;
 SELECT * INTO stock FROM public.artwork_stock WHERE project_id=p.id FOR UPDATE;
 IF stock.project_id IS NOT NULL AND stock.updated_at IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'El inventario cambió. Actualice antes de guardar'; END IF;
 IF stock.state='Vendida' THEN RAISE EXCEPTION 'La venta ya está registrada. No se duplicará'; END IF;
 IF NOT public.project_quality_complete(p.id) THEN RAISE EXCEPTION 'Complete el control de calidad'; END IF;
 IF p.status NOT IN ('Listo para entrega','Entregado') THEN RAISE EXCEPTION 'Termine y revise la obra antes de incorporarla al inventario'; END IF;
 IF p_state='Vendida' THEN
  IF p_buyer IS NULL OR NOT EXISTS(SELECT 1 FROM public.clients WHERE id=p_buyer AND owner_user_id=auth.uid()) OR p_price IS NULL OR p_price<=0 OR p_date IS NULL OR p_date>CURRENT_DATE THEN RAISE EXCEPTION 'Revise comprador, precio y fecha'; END IF;
  IF EXISTS(SELECT 1 FROM public.customer_payments WHERE project_id=p.id) AND (p.client_id IS DISTINCT FROM p_buyer OR p.price IS DISTINCT FROM p_price) THEN RAISE EXCEPTION 'La obra tiene cobros históricos. Conserve comprador y precio o revise la relación comercial antes de vender'; END IF;
  INSERT INTO public.project_audit(owner_user_id,project_id,action,before_data,after_data) VALUES(auth.uid(),p.id,'Venta de producción propia',to_jsonb(p),jsonb_build_object('client_id',p_buyer,'price',p_price,'sold_at',p_date));
  UPDATE public.projects SET client_id=p_buyer,price=p_price WHERE id=p.id;
 END IF;
 SELECT coalesce((SELECT sum(amount) FROM public.cost_entries WHERE project_id=p.id),0)+coalesce((SELECT sum(amount) FROM public.labor_entries WHERE project_id=p.id),0)+coalesce((SELECT m.cost/nullif(m.estimated_copies,0) FROM public.molds m WHERE m.id=p.mold_id),0) INTO cost;
 INSERT INTO public.artwork_stock(project_id,owner_user_id,state,cost_at_entry,buyer_id,sale_price,sold_at)
 VALUES(p.id,auth.uid(),p_state,cost,CASE WHEN p_state='Vendida' THEN p_buyer END,CASE WHEN p_state='Vendida' THEN p_price END,CASE WHEN p_state='Vendida' THEN p_date END)
 ON CONFLICT(project_id) DO UPDATE SET state=excluded.state,buyer_id=excluded.buyer_id,sale_price=excluded.sale_price,sold_at=excluded.sold_at,updated_at=clock_timestamp();
END $$;
REVOKE ALL ON FUNCTION public.validate_project_sketch(),public.new_project_sketch(uuid,uuid),public.project_sketch_approved(uuid),public.protect_sketch_evidence(),public.validate_production_links(),public.audit_project_management(),public.manage_artwork(uuid,text,uuid,numeric,date,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.new_project_sketch(uuid,uuid),public.project_sketch_approved(uuid),public.manage_artwork(uuid,text,uuid,numeric,date,timestamptz) TO authenticated;
COMMIT;

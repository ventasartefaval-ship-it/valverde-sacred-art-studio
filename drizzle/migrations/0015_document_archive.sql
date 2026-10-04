-- PENDING USER AUTHORIZATION: do not run until explicitly approved.
BEGIN;
CREATE TABLE public.document_dossiers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL DEFAULT auth.uid(), title text NOT NULL CHECK(length(trim(title))>0), category text NOT NULL,
 person_name text NOT NULL DEFAULT '', client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL, project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL, supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
 privacy text NOT NULL DEFAULT 'Normal' CHECK(privacy IN ('Normal','Privado')), metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(jsonb_typeof(metadata)='object')
);
CREATE TABLE public.documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL DEFAULT auth.uid(), title text NOT NULL CHECK(length(trim(title))>0), category text NOT NULL, document_type text NOT NULL DEFAULT 'Otro',
 document_date date, amount numeric(16,2) CHECK(amount>=0), client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL, project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL, supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,person_name text NOT NULL DEFAULT '',dossier_id uuid REFERENCES public.document_dossiers(id),
 path text UNIQUE, original_name text NOT NULL DEFAULT '',mime_type text NOT NULL DEFAULT '',size_bytes bigint NOT NULL DEFAULT 0 CHECK(size_bytes BETWEEN 0 AND 20971520), metadata jsonb NOT NULL DEFAULT '{}',
 privacy text NOT NULL DEFAULT 'Normal' CHECK(privacy IN ('Normal','Privado')), use_in_ai boolean NOT NULL DEFAULT false,
 indexing_status text NOT NULL DEFAULT 'not_indexed' CHECK(indexing_status='not_indexed'),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),deleted_at timestamptz,
 CHECK(mime_type NOT IN ('application/xml','text/xml') OR document_type='Factura (referencia)'),CHECK(jsonb_typeof(metadata)='object'),CHECK(privacy<>'Privado' OR NOT use_in_ai),CHECK(path IS NOT NULL OR document_type='Factura (referencia)'),CHECK(path IS NULL OR split_part(path,'/',1)=owner_user_id::text)
);
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_dossiers ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON public.documents,public.document_dossiers TO authenticated;
GRANT ALL ON public.documents,public.document_dossiers TO service_role;
CREATE POLICY document_owner ON public.documents FOR ALL TO authenticated USING(owner_user_id=auth.uid()) WITH CHECK(owner_user_id=auth.uid());
CREATE POLICY dossier_owner ON public.document_dossiers FOR ALL TO authenticated USING(owner_user_id=auth.uid()) WITH CHECK(owner_user_id=auth.uid());
CREATE INDEX documents_owner_category ON public.documents(owner_user_id,category,document_date);
CREATE INDEX documents_dossier ON public.documents(dossier_id);
CREATE FUNCTION public.validate_document_links() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE dossier public.document_dossiers;
BEGIN
 IF NEW.client_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.clients WHERE id=NEW.client_id AND owner_user_id=NEW.owner_user_id) THEN RAISE EXCEPTION 'Cliente no disponible'; END IF;
 IF NEW.project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.projects WHERE id=NEW.project_id AND owner_user_id=NEW.owner_user_id) THEN RAISE EXCEPTION 'Proyecto no disponible'; END IF;
 IF NEW.supplier_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.suppliers WHERE id=NEW.supplier_id AND owner_user_id=NEW.owner_user_id) THEN RAISE EXCEPTION 'Proveedor no disponible'; END IF;
 IF NEW.category IN ('Personal / Trabajadores','Taller / Empresa','Documentos legales y tributarios') THEN NEW.privacy:='Privado'; END IF;
 IF TG_TABLE_NAME='documents' THEN
   IF NEW.document_type IN ('Cédula','RUC','Documento bancario','Documento laboral') THEN NEW.privacy:='Privado'; END IF;
   IF NEW.dossier_id IS NOT NULL THEN
    SELECT * INTO dossier FROM public.document_dossiers WHERE id=NEW.dossier_id AND owner_user_id=NEW.owner_user_id;
    IF dossier.id IS NULL THEN RAISE EXCEPTION 'Expediente no disponible'; END IF;
    IF dossier.privacy='Privado' THEN NEW.privacy:='Privado'; END IF;
   END IF;
   IF NEW.privacy='Privado' THEN NEW.use_in_ai:=false; END IF;
   IF TG_OP='UPDATE' AND (NEW.path IS DISTINCT FROM OLD.path OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id) THEN RAISE EXCEPTION 'El archivo y propietario no pueden cambiar'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER documents_links BEFORE INSERT OR UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.validate_document_links();
CREATE TRIGGER dossier_links BEFORE INSERT OR UPDATE ON public.document_dossiers FOR EACH ROW EXECUTE FUNCTION public.validate_document_links();
CREATE TRIGGER documents_updated BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER dossiers_updated BEFORE UPDATE ON public.document_dossiers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
REVOKE ALL ON FUNCTION public.validate_document_links() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.validate_document_links() TO authenticated;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('sacrum-documents','sacrum-documents',false,20971520,ARRAY['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png','image/webp','application/xml','text/xml']);
CREATE POLICY document_file_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='sacrum-documents' AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY document_file_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='sacrum-documents' AND (storage.foldername(name))[1]=auth.uid()::text AND (NOT EXISTS(SELECT 1 FROM public.documents WHERE path=name) OR EXISTS(SELECT 1 FROM public.documents WHERE path=name AND owner_user_id=auth.uid() AND deleted_at IS NULL)));
CREATE POLICY document_orphan_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='sacrum-documents' AND (storage.foldername(name))[1]=auth.uid()::text AND NOT EXISTS(SELECT 1 FROM public.documents WHERE path=name));
CREATE FUNCTION public.protect_private_dossier_documents() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NEW.privacy='Privado' THEN UPDATE public.documents SET privacy='Privado',use_in_ai=false WHERE dossier_id=NEW.id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER dossier_privacy AFTER UPDATE OF privacy ON public.document_dossiers FOR EACH ROW EXECUTE FUNCTION public.protect_private_dossier_documents();
REVOKE ALL ON FUNCTION public.protect_private_dossier_documents() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.protect_private_dossier_documents() TO authenticated;
COMMIT;

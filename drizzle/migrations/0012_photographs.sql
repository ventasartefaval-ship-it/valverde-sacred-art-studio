-- Fotografías privadas; no almacena PDF ni otros documentos.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('work-photos','work-photos',false,10485760,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO NOTHING;
CREATE TABLE public.work_photos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 entity_kind text NOT NULL CHECK(entity_kind IN ('quote','project','mold','sheet','model','inventory')),
 entity_id uuid NOT NULL, path text NOT NULL, original_name text NOT NULL,
 category text NOT NULL DEFAULT 'Referencia del cliente', photo_date date NOT NULL DEFAULT CURRENT_DATE,
 description text NOT NULL DEFAULT '', is_primary boolean NOT NULL DEFAULT false,
 deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(path LIKE owner_user_id::text || '/%'),
 UNIQUE(owner_user_id,entity_kind,entity_id,path)
);
CREATE UNIQUE INDEX work_photos_primary ON public.work_photos(owner_user_id,entity_kind,entity_id) WHERE is_primary AND deleted_at IS NULL;
CREATE INDEX work_photos_entity ON public.work_photos(owner_user_id,entity_kind,entity_id) WHERE deleted_at IS NULL;
CREATE FUNCTION public.photo_parent_owned(kind text, parent uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
 CASE kind
 WHEN 'quote' THEN RETURN EXISTS(SELECT 1 FROM public.quotes WHERE id=parent AND owner_user_id=auth.uid());
 WHEN 'project' THEN RETURN EXISTS(SELECT 1 FROM public.projects WHERE id=parent AND owner_user_id=auth.uid());
 WHEN 'mold' THEN RETURN EXISTS(SELECT 1 FROM public.molds WHERE id=parent AND owner_user_id=auth.uid());
 WHEN 'sheet' THEN RETURN EXISTS(SELECT 1 FROM public.tech_sheets WHERE id=parent AND owner_user_id=auth.uid());
 WHEN 'model' THEN RETURN EXISTS(SELECT 1 FROM public.artwork_models WHERE id=parent AND owner_user_id=auth.uid());
 WHEN 'inventory' THEN RETURN EXISTS(SELECT 1 FROM public.materials WHERE id=parent AND owner_user_id=auth.uid());
 ELSE RETURN false; END CASE;
END $$;
ALTER TABLE public.work_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.work_photos FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.work_photos TO authenticated;
GRANT ALL ON public.work_photos TO service_role;
CREATE POLICY photos_select ON public.work_photos FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY photos_insert ON public.work_photos FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid() AND public.photo_parent_owned(entity_kind,entity_id));
CREATE POLICY photos_update ON public.work_photos FOR UPDATE TO authenticated USING(owner_user_id=auth.uid() AND public.photo_parent_owned(entity_kind,entity_id)) WITH CHECK(owner_user_id=auth.uid() AND public.photo_parent_owned(entity_kind,entity_id));
CREATE TRIGGER photos_updated_at BEFORE UPDATE ON public.work_photos FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE POLICY photo_objects_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='work-photos' AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY photo_objects_select ON storage.objects FOR SELECT TO authenticated USING(bucket_id='work-photos' AND (storage.foldername(name))[1]=auth.uid()::text AND EXISTS(SELECT 1 FROM public.work_photos p WHERE p.path=name AND p.owner_user_id=auth.uid() AND p.deleted_at IS NULL AND public.photo_parent_owned(p.entity_kind,p.entity_id)));
CREATE POLICY photo_objects_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='work-photos' AND (storage.foldername(name))[1]=auth.uid()::text AND NOT EXISTS(SELECT 1 FROM public.work_photos p WHERE p.path=name AND p.owner_user_id=auth.uid() AND p.deleted_at IS NULL));
-- Inmutabilidad y bloqueo de cotización: evita carreras con la conversión.
CREATE FUNCTION public.validate_photo_reference() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.owner_user_id,NEW.path,NEW.entity_kind,NEW.entity_id) IS DISTINCT FROM (OLD.owner_user_id,OLD.path,OLD.entity_kind,OLD.entity_id) THEN RAISE EXCEPTION 'La referencia de una fotografía no puede cambiar.'; END IF;
 IF NEW.entity_kind='quote' THEN PERFORM 1 FROM public.quotes WHERE id=NEW.entity_id AND owner_user_id=NEW.owner_user_id FOR UPDATE; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_photo_reference BEFORE INSERT OR UPDATE ON public.work_photos FOR EACH ROW EXECUTE FUNCTION public.validate_photo_reference();
CREATE FUNCTION public.copy_quote_photos() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.quote_id IS NOT NULL THEN
 INSERT INTO public.work_photos(owner_user_id,entity_kind,entity_id,path,original_name,category,photo_date,description,is_primary)
 SELECT NEW.owner_user_id,'project',NEW.id,path,original_name,category,photo_date,description,is_primary FROM public.work_photos WHERE owner_user_id=NEW.owner_user_id AND entity_kind='quote' AND entity_id=NEW.quote_id AND deleted_at IS NULL ON CONFLICT DO NOTHING;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER copy_quote_photos AFTER INSERT ON public.projects FOR EACH ROW EXECUTE FUNCTION public.copy_quote_photos();
CREATE FUNCTION public.copy_later_quote_photo() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.entity_kind='quote' THEN
 INSERT INTO public.work_photos(owner_user_id,entity_kind,entity_id,path,original_name,category,photo_date,description)
 SELECT NEW.owner_user_id,'project',p.id,NEW.path,NEW.original_name,NEW.category,NEW.photo_date,NEW.description FROM public.projects p WHERE p.quote_id=NEW.entity_id AND p.owner_user_id=NEW.owner_user_id ON CONFLICT DO NOTHING;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER copy_later_quote_photo AFTER INSERT ON public.work_photos FOR EACH ROW EXECUTE FUNCTION public.copy_later_quote_photo();
CREATE FUNCTION public.set_primary_work_photo(photo_id uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.work_photos%ROWTYPE;
BEGIN
 SELECT * INTO p FROM public.work_photos WHERE id=photo_id AND owner_user_id=auth.uid() AND deleted_at IS NULL;
 IF NOT FOUND OR NOT public.photo_parent_owned(p.entity_kind,p.entity_id) THEN RAISE EXCEPTION 'Foto no disponible.'; END IF;
 -- Todas las mutaciones de una galería toman el mismo bloqueo de cotización primero.
 IF p.entity_kind='quote' THEN PERFORM 1 FROM public.quotes WHERE id=p.entity_id FOR UPDATE; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p.owner_user_id::text||p.entity_kind||p.entity_id::text,0));
 UPDATE public.work_photos SET is_primary=false WHERE owner_user_id=p.owner_user_id AND entity_kind=p.entity_kind AND entity_id=p.entity_id AND is_primary;
 UPDATE public.work_photos SET is_primary=true WHERE id=photo_id AND deleted_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.photo_parent_owned(text,uuid),public.validate_photo_reference(),public.copy_quote_photos(),public.copy_later_quote_photo(),public.set_primary_work_photo(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.photo_parent_owned(text,uuid),public.set_primary_work_photo(uuid) TO authenticated;

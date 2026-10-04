-- Independent owner-selected document privacy and AI consent. No existing rows are changed.
BEGIN;
DO $$
DECLARE constraint_name text;
BEGIN
 FOR constraint_name IN SELECT conname FROM pg_constraint
 WHERE conrelid = 'public.documents'::regclass AND contype = 'c'
 AND pg_get_constraintdef(oid) LIKE '%privacy%'
 AND pg_get_constraintdef(oid) LIKE '%use_in_ai%'
 LOOP
  EXECUTE format('ALTER TABLE public.documents DROP CONSTRAINT %I', constraint_name);
 END LOOP;
END $$;
DROP TRIGGER IF EXISTS dossier_privacy ON public.document_dossiers;
CREATE OR REPLACE FUNCTION public.validate_document_links() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE dossier public.document_dossiers;
BEGIN
 IF NEW.client_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.clients WHERE id=NEW.client_id AND owner_user_id=NEW.owner_user_id) THEN RAISE EXCEPTION 'Cliente no disponible'; END IF;
 IF NEW.project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.projects WHERE id=NEW.project_id AND owner_user_id=NEW.owner_user_id) THEN RAISE EXCEPTION 'Proyecto no disponible'; END IF;
 IF NEW.supplier_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.suppliers WHERE id=NEW.supplier_id AND owner_user_id=NEW.owner_user_id) THEN RAISE EXCEPTION 'Proveedor no disponible'; END IF;
 IF TG_TABLE_NAME='documents' THEN
   IF NEW.dossier_id IS NOT NULL THEN
    SELECT * INTO dossier FROM public.document_dossiers WHERE id=NEW.dossier_id AND owner_user_id=NEW.owner_user_id;
    IF dossier.id IS NULL THEN RAISE EXCEPTION 'Expediente no disponible'; END IF;
   END IF;
   IF TG_OP='UPDATE' AND (NEW.path IS DISTINCT FROM OLD.path OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id) THEN RAISE EXCEPTION 'El archivo y propietario no pueden cambiar'; END IF;
 END IF;
 RETURN NEW;
END $$;
COMMIT;

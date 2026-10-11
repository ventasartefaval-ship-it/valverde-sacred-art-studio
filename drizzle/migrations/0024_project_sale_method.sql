BEGIN;
ALTER TABLE public.projects ADD COLUMN sale_method text CHECK (sale_method IN ('quote','whatsapp'));
CREATE OR REPLACE FUNCTION public.audit_project_management() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE pid uuid;
BEGIN
 IF TG_TABLE_NAME='projects' THEN pid:=NEW.id; ELSE pid:=NEW.project_id; END IF;
 IF TG_TABLE_NAME='projects' AND TG_OP='UPDATE' THEN
 IF (NEW.sale_method,NEW.project_kind,NEW.sketch_requirement,NEW.sketch_justification,NEW.quality_checks,NEW.critical_documents) IS NOT DISTINCT FROM (OLD.sale_method,OLD.project_kind,OLD.sketch_requirement,OLD.sketch_justification,OLD.quality_checks,OLD.critical_documents) THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO public.project_audit(owner_user_id,project_id,action,before_data,after_data) VALUES(NEW.owner_user_id,pid,TG_TABLE_NAME||':'||TG_OP,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW));
 RETURN NEW;
END $$;
COMMIT;

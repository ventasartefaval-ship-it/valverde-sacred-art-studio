BEGIN;
DO $$
DECLARE owner uuid; q public.quotes%ROWTYPE; p public.projects%ROWTYPE; photo uuid; copied uuid; result text;
BEGIN
 SELECT owner_user_id INTO owner FROM public.projects LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',owner::text,true);
 INSERT INTO public.quotes(owner_user_id,work_name,status,dimensions) VALUES(owner,'TEST FOTOS TRANSACCIONAL','Aceptada','40 x 60 cm') RETURNING * INTO q;
 INSERT INTO public.work_photos(owner_user_id,entity_kind,entity_id,path,original_name,is_primary,description) VALUES(owner,'quote',q.id,owner::text||'/test-rollback.jpg','test.jpg',true,'Referencia de prueba') RETURNING id INTO photo;
 SELECT * INTO p FROM public.projects WHERE owner_user_id=owner LIMIT 1;
 p.id:=gen_random_uuid();p.quote_id:=q.id;p.client_id:=q.client_id;p.seller_id:=q.seller_id;p.name:='TEST FOTOS TRANSACCIONAL';p.code:=NULL;
 result:=public.convert_quote_to_project(to_jsonb(q),to_jsonb(p),jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'project_id',p.id,'step_order',1,'name','Referencia','responsible','','status','Pendiente','notes','')));
 SELECT id INTO copied FROM public.work_photos WHERE entity_kind='project' AND entity_id=p.id AND path=owner::text||'/test-rollback.jpg' AND is_primary AND description='Referencia de prueba';
 IF copied IS NULL THEN RAISE EXCEPTION 'No se transfirió la foto y sus metadatos'; END IF;
 PERFORM public.set_primary_work_photo(copied);
 UPDATE public.work_photos SET deleted_at=now(),is_primary=false WHERE id=copied;
 IF NOT EXISTS(SELECT 1 FROM public.work_photos WHERE id=photo AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Eliminar en proyecto afectó la cotización'; END IF;
 INSERT INTO public.work_photos(owner_user_id,entity_kind,entity_id,path,original_name) VALUES(owner,'quote',q.id,owner::text||'/test-later-rollback.jpg','later.jpg');
 IF NOT EXISTS(SELECT 1 FROM public.work_photos WHERE entity_kind='project' AND entity_id=p.id AND path=owner::text||'/test-later-rollback.jpg') THEN RAISE EXCEPTION 'Foto posterior a conversión no disponible'; END IF;
END $$;
ROLLBACK;
SELECT 'OK: conversión real, principal, metadatos, borrado independiente y fotos posteriores; rollback completo' AS resultado;

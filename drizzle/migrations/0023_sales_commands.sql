-- Prepared only: do not apply to production until the release is authorized.
BEGIN;
CREATE TABLE public.sales_period_targets (
 owner_user_id uuid NOT NULL DEFAULT auth.uid(), date_from date NOT NULL, date_to date NOT NULL,
 amount numeric(14,2) NOT NULL CHECK(amount>0 AND amount<1000000000000),
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner_user_id,date_from,date_to), CHECK(date_to>=date_from)
);
ALTER TABLE public.sales_period_targets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_period_targets FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.sales_period_targets TO authenticated;
CREATE POLICY period_targets_read ON public.sales_period_targets FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY period_targets_write ON public.sales_period_targets FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE POLICY period_targets_update ON public.sales_period_targets FOR UPDATE TO authenticated USING(owner_user_id=auth.uid() AND public.is_commission_admin()) WITH CHECK(owner_user_id=auth.uid() AND public.is_commission_admin());
CREATE TRIGGER period_targets_audit AFTER INSERT OR UPDATE ON public.sales_period_targets FOR EACH ROW EXECUTE FUNCTION public.audit_sales_planning();
CREATE TABLE public.sales_command_receipts (
 owner_user_id uuid NOT NULL, request_id uuid NOT NULL, payload jsonb NOT NULL, project_id uuid NOT NULL REFERENCES public.projects(id), PRIMARY KEY(owner_user_id,request_id)
);
ALTER TABLE public.sales_command_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_command_receipts FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.register_confirmed_sale(p_request uuid,p_data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_client uuid; v_project uuid; v_name text:=trim(p_data->>'name');
 v_client_name text:=trim(p_data->>'client_name'); v_amount numeric:=(p_data->>'amount')::numeric;
 v_advance numeric:=(p_data->>'advance')::numeric; v_date date:=(p_data->>'date')::date;
 v_existing public.projects%ROWTYPE; v_receipt public.sales_command_receipts%ROWTYPE; v_count integer;
BEGIN
 IF v_owner IS NULL OR NOT public.is_commission_admin() THEN RAISE EXCEPTION 'Se requiere la cuenta administradora'; END IF;
 IF p_request IS NULL OR v_date IS NULL OR v_date>(now() AT TIME ZONE 'America/Guayaquil')::date OR v_amount IS NULL OR v_advance IS NULL OR v_amount<=0 OR v_amount>=1000000000000 OR v_advance<0 OR v_advance>v_amount OR round(v_amount,2)<>v_amount OR round(v_advance,2)<>v_advance OR coalesce(v_name,'')='' THEN RAISE EXCEPTION 'Revisa fecha, obra, importe y anticipo'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_owner::text,0));
 SELECT * INTO v_receipt FROM public.sales_command_receipts WHERE owner_user_id=v_owner AND request_id=p_request;
 IF FOUND THEN
   IF v_receipt.payload<>p_data THEN RAISE EXCEPTION 'La solicitud ya fue usada con otros datos'; END IF;
   RETURN v_receipt.project_id;
 END IF;
 v_client:=nullif(p_data->>'client_id','')::uuid;
 IF v_client IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.clients WHERE id=v_client AND owner_user_id=v_owner) THEN RAISE EXCEPTION 'Cliente no disponible'; END IF;
 ELSE
   IF coalesce(v_client_name,'')='' THEN RAISE EXCEPTION 'Indica el cliente'; END IF;
   SELECT count(*) INTO v_count FROM public.clients WHERE owner_user_id=v_owner AND lower(trim(name))=lower(v_client_name);
   IF v_count>0 THEN RAISE EXCEPTION 'El cliente ya existe. Selecciónalo antes de confirmar'; END IF;
   IF coalesce(p_data->>'client_type','') NOT IN ('Parroquia','Orden religiosa','Diócesis','Coleccionista privado','Cofradía','Empresa') THEN RAISE EXCEPTION 'Selecciona el tipo de cliente'; END IF;
   INSERT INTO public.clients(owner_user_id,name,type,stage) VALUES(v_owner,v_client_name,p_data->>'client_type','Confirmado') RETURNING id INTO v_client;
 END IF;
 v_project:=nullif(p_data->>'project_id','')::uuid;
 IF v_project IS NOT NULL THEN
   SELECT * INTO v_existing FROM public.projects WHERE id=v_project AND owner_user_id=v_owner FOR UPDATE;
   IF NOT FOUND OR v_existing.client_id IS DISTINCT FROM v_client OR v_existing.price<>v_amount THEN RAISE EXCEPTION 'El cliente o importe no coincide con el proyecto. Revisa los datos'; END IF;
   IF EXISTS(SELECT 1 FROM public.sales_dates WHERE project_id=v_project) THEN RAISE EXCEPTION 'Esta venta ya está registrada'; END IF;
   IF v_existing.advance<>0 OR EXISTS(SELECT 1 FROM public.customer_payments WHERE project_id=v_project) THEN RAISE EXCEPTION 'El proyecto tiene cobros previos. Usa Registrar venta en Proyectos para conservarlos sin duplicarlos'; END IF;
 ELSE
   IF EXISTS(SELECT 1 FROM public.projects WHERE owner_user_id=v_owner AND client_id=v_client AND lower(trim(name))=lower(v_name)) THEN RAISE EXCEPTION 'Ya existe esta obra para el cliente. Selecciónala antes de confirmar'; END IF;
   IF coalesce(p_data->>'work_type','') NOT IN ('Paneles de vidrio','Vitral','Escultura','Óleo sobre lienzo o tabla','Mural','Restauración','Otro') THEN RAISE EXCEPTION 'Selecciona el tipo de obra'; END IF;
   INSERT INTO public.projects(owner_user_id,client_id,name,work_type,price,advance,status,phase,commission_basis)
    VALUES(v_owner,v_client,v_name,p_data->>'work_type',v_amount,0,'Presupuesto','Pendiente','profit') RETURNING id INTO v_project;
 END IF;
 INSERT INTO public.sales_dates(owner_user_id,project_id,sale_date) VALUES(v_owner,v_project,v_date);
 IF v_advance>0 THEN
   IF coalesce(p_data->>'method','') NOT IN ('Efectivo','Transferencia','Depósito','Cheque','Tarjeta','Otro') THEN RAISE EXCEPTION 'Selecciona el medio de pago real'; END IF;
   INSERT INTO public.customer_payments(owner_user_id,project_id,date,amount,method,note) VALUES(v_owner,v_project,v_date,v_advance,p_data->>'method','Anticipo confirmado desde Valverde IA');
 END IF;
 INSERT INTO public.sales_command_receipts VALUES(v_owner,p_request,p_data,v_project);
 RETURN v_project;
END $$;
REVOKE ALL ON FUNCTION public.register_confirmed_sale(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_confirmed_sale(uuid,jsonb) TO authenticated;
COMMIT;

-- Prepared only: do not apply until release is authorized. Existing records unchanged.
BEGIN;
CREATE TABLE public.voice_command_receipts (
 owner_user_id uuid NOT NULL, request_id uuid NOT NULL, fingerprint text NOT NULL,
 payload jsonb NOT NULL, result_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_user_id,request_id), UNIQUE(owner_user_id,fingerprint)
);
ALTER TABLE public.voice_command_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voice_command_receipts FROM anon,authenticated;
GRANT SELECT ON public.voice_command_receipts TO authenticated;
CREATE POLICY own_voice_receipts ON public.voice_command_receipts FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE FUNCTION public.voice_normalize(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT lower(regexp_replace(trim(translate(coalesce(v,''),'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun')),'\s+',' ','g'))
$$;
CREATE FUNCTION public.confirm_voice_command(p_request uuid,p_payload jsonb,p_confirmed boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
#variable_conflict use_variable
<<voice>>
DECLARE uid uuid:=auth.uid(); kind text:=p_payload->>'kind'; result uuid; existing public.voice_command_receipts;
 pid uuid; amount numeric; day date; name text; org text; concept text; method text;
 account public.supplier_purchases; project public.projects; fingerprint text;
BEGIN
 IF uid IS NULL OR p_request IS NULL OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirme la operación con una sesión válida'; END IF;
 IF kind NOT IN ('expense','supplier_payment','income','client') OR kind IS NULL THEN RAISE EXCEPTION 'Comando no permitido'; END IF;
 -- One transaction per owner prevents concurrent replays and duplicate clients.
 PERFORM pg_advisory_xact_lock(hashtextextended('voice:'||uid::text,0));
 SELECT * INTO existing FROM public.voice_command_receipts WHERE owner_user_id=uid AND request_id=p_request;
 IF FOUND THEN
  IF existing.payload IS DISTINCT FROM p_payload THEN RAISE EXCEPTION 'La solicitud ya fue utilizada; cierre y prepare otra operación'; END IF;
  RETURN existing.result_id;
 END IF;
 name:=trim(coalesce(p_payload->>'name','')); org:=trim(coalesce(p_payload->>'organization',''));
 concept:=trim(coalesce(p_payload->>'concept','')); method:=coalesce(p_payload->>'method','');
 IF kind='client' THEN
  IF length(name)<2 OR length(name)>200 OR length(org)>300 THEN RAISE EXCEPTION 'Revise nombre e institución'; END IF;
  SELECT c.id INTO result FROM public.clients c WHERE c.owner_user_id=uid AND (public.voice_normalize(c.name)=public.voice_normalize(voice.name) OR (org<>'' AND public.voice_normalize(c.organization)=public.voice_normalize(org))) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Ya existe un cliente con ese nombre o institución. Abra Clientes y revise el registro'; END IF;
  fingerprint:=md5(jsonb_build_array(kind,public.voice_normalize(name),public.voice_normalize(org))::text);
 ELSE
  pid:=(p_payload->>'project')::uuid; amount:=(p_payload->>'amount')::numeric; day:=(p_payload->>'date')::date;
  IF amount IS NULL OR amount<=0 OR amount<>round(amount,2) OR amount>999999999999.99 OR day IS NULL OR day>(now() AT TIME ZONE 'America/Guayaquil')::date OR concept='' OR length(concept)>2000 THEN RAISE EXCEPTION 'Revise importe, fecha y concepto'; END IF;
  IF method NOT IN ('Efectivo','Transferencia','Depósito','Cheque','Tarjeta','Otro') THEN RAISE EXCEPTION 'Seleccione una forma de pago válida'; END IF;
  SELECT * INTO project FROM public.projects WHERE id=pid AND owner_user_id=uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proyecto no disponible en su cuenta'; END IF;
  fingerprint:=md5(jsonb_build_array(kind,pid,amount,day,coalesce(p_payload->>'purchase',''),public.voice_normalize(name),public.voice_normalize(concept),method)::text);
 END IF;
 IF EXISTS(SELECT 1 FROM public.voice_command_receipts WHERE owner_user_id=uid AND voice_command_receipts.fingerprint=voice.fingerprint) THEN RAISE EXCEPTION 'Esta operación ya se registró. Revise el módulo antes de repetirla'; END IF;
 IF kind='client' THEN
  INSERT INTO public.clients(owner_user_id,name,organization) VALUES(uid,name,org) RETURNING id INTO result;
 ELSIF kind='expense' THEN
  IF name='' THEN RAISE EXCEPTION 'Indique proveedor o responsable'; END IF;
  IF EXISTS(SELECT 1 FROM public.cost_entries e WHERE e.owner_user_id=uid AND e.project_id=pid AND e.date=day AND e.amount=amount AND public.voice_normalize(e.concept)=public.voice_normalize(concept) AND public.voice_normalize(e.supplier)=public.voice_normalize(name)) THEN RAISE EXCEPTION 'Ya existe un gasto equivalente'; END IF;
  INSERT INTO public.cost_entries(owner_user_id,project_id,date,concept,supplier,amount,quantity,unit_cost,category,stage,payable_auto,notes)
  VALUES(uid,pid,day,concept,name,amount,1,amount,'Otros','F. Otros',false,'Registrado con confirmación de Valverde. Costo; no acredita pago.') RETURNING id INTO result;
 ELSIF kind='income' THEN
  IF project.advance>0 AND NOT EXISTS(SELECT 1 FROM public.customer_payments WHERE project_id=pid) THEN RAISE EXCEPTION 'El proyecto tiene un anticipo histórico sin desglose. Revíselo antes de añadir abonos'; END IF;
  IF project.client_id IS NULL THEN RAISE EXCEPTION 'Vincule primero el comprador real al proyecto'; END IF;
  IF amount>project.price-coalesce((SELECT sum(c.amount) FROM public.customer_payments c WHERE c.project_id=pid),0) THEN RAISE EXCEPTION 'El abono supera el saldo del proyecto'; END IF;
  IF EXISTS(SELECT 1 FROM public.customer_payments c WHERE c.project_id=pid AND c.date=day AND c.amount=amount ) THEN RAISE EXCEPTION 'Ya existe un abono equivalente'; END IF;
  INSERT INTO public.customer_payments(owner_user_id,project_id,date,amount,method,note) VALUES(uid,pid,day,amount,method,concept) RETURNING id INTO result;
 ELSE
  SELECT * INTO account FROM public.supplier_purchases WHERE id=(p_payload->>'purchase')::uuid AND owner_user_id=uid AND project_id=pid FOR UPDATE;
  IF NOT FOUND OR account.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'Seleccione una cuenta vigente del proveedor y proyecto'; END IF;
  IF EXISTS(SELECT 1 FROM public.supplier_payment_entries e WHERE e.purchase_id=account.id AND e.payment_date=day AND e.amount=amount AND e.kind='payment') THEN RAISE EXCEPTION 'Ya existe un pago de ese importe y fecha en esta cuenta. Revíselo antes de repetirlo'; END IF;
  PERFORM public.record_supplier_payment(account.id,amount,day,concept||' · '||method,(p_payload->>'expected_paid')::numeric);
  result:=account.id;
 END IF;
 INSERT INTO public.voice_command_receipts(owner_user_id,request_id,fingerprint,payload,result_id) VALUES(uid,p_request,fingerprint,p_payload,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.voice_normalize(text),public.confirm_voice_command(uuid,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.confirm_voice_command(uuid,jsonb,boolean) TO authenticated;
CREATE FUNCTION public.voice_command_status() RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.voice_command_status() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.voice_command_status() TO authenticated;
COMMIT;

-- REVIEW ONLY. Apply separately after approval; never through the legacy journal.
-- Additive CRM storage. Does not backfill or modify clients, quotes, projects or payments.
BEGIN;
CREATE TABLE public.crm_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  contact_name text NOT NULL CHECK (length(btrim(contact_name)) BETWEEN 1 AND 160),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 40),
  city text NOT NULL DEFAULT '' CHECK (length(city) <= 160),
  artwork text NOT NULL CHECK (length(btrim(artwork)) BETWEEN 1 AND 240),
  finish text NOT NULL DEFAULT 'Por definir' CHECK (length(finish) <= 240),
  amount numeric(14,2) CHECK (amount >= 0 AND amount <= 100000000),
  stage text NOT NULL DEFAULT 'Consulta' CHECK (stage IN ('Consulta','Interesado','Cotización enviada','Reserva con abono','Venta confirmada','No concretado')),
  source text NOT NULL DEFAULT 'WhatsApp' CHECK (source IN ('Instagram','Facebook','WhatsApp','Recomendación','Exposición','Otro')),
  ad_name text NOT NULL DEFAULT '' CHECK (length(ad_name) <= 240),
  priority text NOT NULL DEFAULT 'Media' CHECK (priority IN ('Alta','Media','Baja')),
  next_follow_up date,
  next_action text NOT NULL DEFAULT '' CHECK (length(next_action) <= 1000),
  last_contact_on date,
  deposit_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0 AND deposit_amount <= 100000000),
  deposit_on date,
  confirmation_note text NOT NULL DEFAULT '' CHECK (length(confirmation_note) <= 2000),
  closed_on date,
  lost_reason text NOT NULL DEFAULT '' CHECK (length(lost_reason) <= 2000),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 12000),
  archived boolean NOT NULL DEFAULT false,
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (deposit_amount = 0 OR (amount IS NOT NULL AND deposit_amount <= amount AND deposit_on IS NOT NULL AND length(btrim(confirmation_note)) > 0)),
  CHECK (stage <> 'Reserva con abono' OR deposit_amount > 0),
  CHECK (stage NOT IN ('Cotización enviada','Reserva con abono','Venta confirmada') OR (amount IS NOT NULL AND amount > 0)),
  CHECK (stage <> 'Venta confirmada' OR (closed_on IS NOT NULL AND length(btrim(confirmation_note)) > 0)),
  CHECK (stage = 'Venta confirmada' OR closed_on IS NULL),
  CHECK (stage <> 'No concretado' OR length(btrim(lost_reason)) > 0),
  CHECK (archived OR stage IN ('Venta confirmada','No concretado') OR (next_follow_up IS NOT NULL AND length(btrim(next_action)) > 0))
);
CREATE INDEX crm_opportunities_owner_followup ON public.crm_opportunities(owner_user_id, next_follow_up) WHERE NOT archived;
CREATE INDEX crm_opportunities_owner_created ON public.crm_opportunities(owner_user_id, created_at DESC, id);
CREATE TABLE public.crm_operations (
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  opportunity_id uuid NOT NULL REFERENCES public.crm_opportunities(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  payload jsonb NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_user_id, request_id)
);
CREATE TABLE public.crm_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opportunity_id uuid NOT NULL REFERENCES public.crm_opportunities(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('Creada','Actualizada','Archivada','Restaurada')),
  from_stage text,
  to_stage text NOT NULL,
  channel text CHECK (channel IN ('WhatsApp','Llamada','Visita','Correo','Otro')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 4000),
  contacted_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(owner_user_id, request_id) REFERENCES public.crm_operations(owner_user_id, request_id),
  UNIQUE(owner_user_id, request_id)
);
CREATE INDEX crm_activities_owner_opportunity ON public.crm_activities(owner_user_id, opportunity_id, created_at DESC);

ALTER TABLE public.crm_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_activities ENABLE ROW LEVEL SECURITY;
CREATE POLICY crm_opportunities_read ON public.crm_opportunities FOR SELECT TO authenticated USING (owner_user_id = auth.uid());
CREATE POLICY crm_operations_read ON public.crm_operations FOR SELECT TO authenticated USING (owner_user_id = auth.uid());
CREATE POLICY crm_activities_read ON public.crm_activities FOR SELECT TO authenticated USING (owner_user_id = auth.uid());
REVOKE ALL ON public.crm_opportunities,public.crm_operations,public.crm_activities FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.crm_opportunities,public.crm_operations,public.crm_activities TO authenticated;

CREATE FUNCTION public.crm_opportunity_version() RETURNS trigger LANGUAGE plpgsql SET search_path = public,pg_temp AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.owner_user_id <> OLD.owner_user_id THEN RAISE EXCEPTION 'No se puede cambiar el propietario de la oportunidad.'; END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END $$;
CREATE TRIGGER crm_opportunity_version BEFORE UPDATE ON public.crm_opportunities FOR EACH ROW EXECUTE FUNCTION public.crm_opportunity_version();

CREATE FUNCTION public.save_crm_opportunity(p_id uuid,p_expected_version bigint,p_request_id uuid,p_value jsonb,p_activity jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public,pg_temp AS $$
DECLARE
  v_owner uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'America/Guayaquil')::date;
  v_old public.crm_opportunities%ROWTYPE;
  v_new public.crm_opportunities%ROWTYPE;
  v_input public.crm_opportunities%ROWTYPE;
  v_operation public.crm_operations%ROWTYPE;
  v_payload jsonb;
  v_inserted uuid;
  v_action text;
  v_key text;
  v_note text := '';
  v_channel text;
  v_contacted date;
BEGIN
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Inicia sesión para usar el CRM.'; END IF;
  IF p_id IS NULL OR p_request_id IS NULL OR jsonb_typeof(p_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Revisa los datos de la oportunidad.'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_value) k WHERE k NOT IN ('client_id','contact_name','phone','city','artwork','finish','amount','stage','source','ad_name','priority','next_follow_up','next_action','last_contact_on','deposit_amount','deposit_on','confirmation_note','closed_on','lost_reason','notes','archived')) THEN RAISE EXCEPTION 'La solicitud incluye campos no permitidos.'; END IF;
  FOREACH v_key IN ARRAY ARRAY['contact_name','phone','city','artwork','finish','stage','source','ad_name','priority','next_action','confirmation_note','lost_reason','notes'] LOOP
    IF jsonb_typeof(p_value->v_key) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Revisa los campos de texto.'; END IF;
    p_value := jsonb_set(p_value,ARRAY[v_key],to_jsonb(btrim(p_value->>v_key)));
  END LOOP;
  IF jsonb_typeof(p_value->'archived') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_value->'deposit_amount') IS DISTINCT FROM 'number' OR jsonb_typeof(p_value->'amount') NOT IN ('number','null') THEN RAISE EXCEPTION 'Revisa los valores de la oportunidad.'; END IF;
  IF (p_value->>'amount')::numeric IS DISTINCT FROM round((p_value->>'amount')::numeric,2) OR (p_value->>'deposit_amount')::numeric <> round((p_value->>'deposit_amount')::numeric,2) THEN RAISE EXCEPTION 'Los importes admiten hasta dos decimales.'; END IF;
  v_input := jsonb_populate_record(NULL::public.crm_opportunities,p_value);
  IF v_input.client_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients c WHERE c.id=v_input.client_id AND c.owner_user_id=v_owner) THEN RAISE EXCEPTION 'El cliente vinculado no está disponible en tu cuenta.'; END IF;
  IF v_input.last_contact_on > v_today OR v_input.deposit_on > v_today OR v_input.closed_on > v_today THEN RAISE EXCEPTION 'Un contacto, abono o cierre realizado no puede tener fecha futura.'; END IF;
  IF v_input.stage <> 'Venta confirmada' AND v_input.closed_on IS NOT NULL THEN RAISE EXCEPTION 'La fecha de cierre corresponde a una venta confirmada.'; END IF;
  IF p_activity IS NOT NULL AND p_activity <> 'null'::jsonb THEN
    IF jsonb_typeof(p_activity) IS DISTINCT FROM 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_activity) k WHERE k NOT IN ('channel','note','contacted_on')) THEN RAISE EXCEPTION 'Revisa la actividad de seguimiento.'; END IF;
    v_note := btrim(p_activity->>'note'); v_channel := p_activity->>'channel'; v_contacted := (p_activity->>'contacted_on')::date;
    IF v_note IS NULL OR length(v_note) NOT BETWEEN 1 AND 4000 OR v_channel IS NULL OR v_channel NOT IN ('WhatsApp','Llamada','Visita','Correo','Otro') OR v_contacted IS NULL OR v_contacted > v_today THEN RAISE EXCEPTION 'Revisa la nota, el canal y la fecha del contacto.'; END IF;
    p_activity := jsonb_build_object('channel',v_channel,'note',v_note,'contacted_on',v_contacted::text);
    v_input.last_contact_on := greatest(v_input.last_contact_on,v_contacted);
  ELSE p_activity := NULL; END IF;
  v_payload := jsonb_build_object('value',p_value,'activity',p_activity,'expected_version',p_expected_version);
  INSERT INTO public.crm_operations(owner_user_id,request_id,opportunity_id,payload) VALUES(v_owner,p_request_id,p_id,v_payload)
    ON CONFLICT(owner_user_id,request_id) DO NOTHING RETURNING request_id INTO v_inserted;
  IF v_inserted IS NULL THEN
    SELECT * INTO v_operation FROM public.crm_operations WHERE owner_user_id=v_owner AND request_id=p_request_id;
    IF v_operation.opportunity_id <> p_id OR v_operation.payload <> v_payload OR v_operation.result IS NULL THEN RAISE EXCEPTION 'Esta operación corresponde a otros datos. Actualiza antes de guardar.'; END IF;
    RETURN v_operation.result;
  END IF;
  IF p_expected_version IS NULL THEN
    v_action := 'Creada';
    INSERT INTO public.crm_opportunities(id,owner_user_id,client_id,contact_name,phone,city,artwork,finish,amount,stage,source,ad_name,priority,next_follow_up,next_action,last_contact_on,deposit_amount,deposit_on,confirmation_note,closed_on,lost_reason,notes,archived)
    VALUES(p_id,v_owner,v_input.client_id,v_input.contact_name,v_input.phone,v_input.city,v_input.artwork,v_input.finish,v_input.amount,v_input.stage,v_input.source,v_input.ad_name,v_input.priority,v_input.next_follow_up,v_input.next_action,v_input.last_contact_on,v_input.deposit_amount,v_input.deposit_on,v_input.confirmation_note,v_input.closed_on,v_input.lost_reason,v_input.notes,v_input.archived)
    RETURNING * INTO v_new;
  ELSE
    SELECT * INTO v_old FROM public.crm_opportunities WHERE id=p_id AND owner_user_id=v_owner FOR UPDATE;
    IF NOT FOUND OR v_old.version <> p_expected_version THEN RAISE EXCEPTION 'La oportunidad cambió en otro dispositivo. Actualiza antes de guardar.'; END IF;
    v_action := CASE WHEN NOT v_old.archived AND v_input.archived THEN 'Archivada' WHEN v_old.archived AND NOT v_input.archived THEN 'Restaurada' ELSE 'Actualizada' END;
    UPDATE public.crm_opportunities SET client_id=v_input.client_id,contact_name=v_input.contact_name,phone=v_input.phone,city=v_input.city,artwork=v_input.artwork,finish=v_input.finish,amount=v_input.amount,stage=v_input.stage,source=v_input.source,ad_name=v_input.ad_name,priority=v_input.priority,next_follow_up=v_input.next_follow_up,next_action=v_input.next_action,last_contact_on=v_input.last_contact_on,deposit_amount=v_input.deposit_amount,deposit_on=v_input.deposit_on,confirmation_note=v_input.confirmation_note,closed_on=v_input.closed_on,lost_reason=v_input.lost_reason,notes=v_input.notes,archived=v_input.archived WHERE id=p_id AND owner_user_id=v_owner RETURNING * INTO v_new;
  END IF;
  INSERT INTO public.crm_activities(owner_user_id,opportunity_id,request_id,action,from_stage,to_stage,channel,note,contacted_on) VALUES(v_owner,p_id,p_request_id,v_action,v_old.stage,v_new.stage,v_channel,v_note,v_contacted);
  UPDATE public.crm_operations SET result=to_jsonb(v_new) WHERE owner_user_id=v_owner AND request_id=p_request_id;
  RETURN to_jsonb(v_new);
EXCEPTION
  WHEN unique_violation THEN RAISE EXCEPTION 'La oportunidad ya existe. Actualiza para comprobarla antes de guardar otra vez.';
  WHEN check_violation OR not_null_violation OR invalid_text_representation OR datetime_field_overflow OR numeric_value_out_of_range THEN RAISE EXCEPTION 'Revisa la etapa, los importes, las fechas y la confirmación antes de guardar.';
END $$;
REVOKE ALL ON FUNCTION public.crm_opportunity_version() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.save_crm_opportunity(uuid,bigint,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_crm_opportunity(uuid,bigint,uuid,jsonb,jsonb) TO authenticated;
COMMIT;

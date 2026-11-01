-- REVIEW ONLY: apply after 0038, separately approved; never replay the legacy journal.
-- Private inbound capture and human handoff. No payment or sale is created here.
BEGIN;
CREATE TABLE public.crm_whatsapp_conversations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL REFERENCES auth.users(id),
 phone_number_id text NOT NULL CHECK (phone_number_id ~ '^[0-9]+$'),
 customer_id text NOT NULL CHECK (customer_id ~ '^[0-9]{8,15}$'),
 name text NOT NULL DEFAULT '' CHECK (length(name)<=160),
 original_ad_id text NOT NULL CHECK (original_ad_id ~ '^[0-9]+$'),
 opportunity_id uuid NOT NULL REFERENCES public.crm_opportunities(id),
 mode text NOT NULL CHECK (mode IN ('automatic','human','stopped')),
 awaiting_piece boolean NOT NULL DEFAULT false,
 medallion_explained boolean NOT NULL DEFAULT false,
 needs_attention boolean NOT NULL DEFAULT false,
 handoff_reason text NOT NULL DEFAULT '',
 requested_piece text,
 latest_at timestamptz NOT NULL,
 version bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_user_id,phone_number_id,customer_id), UNIQUE(id,owner_user_id)
);
CREATE INDEX crm_whatsapp_attention ON public.crm_whatsapp_conversations(owner_user_id,needs_attention,latest_at DESC);
CREATE TABLE public.crm_whatsapp_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL REFERENCES auth.users(id),
 conversation_id uuid NOT NULL,
 phone_number_id text NOT NULL,
 provider_id text NOT NULL CHECK (length(provider_id) BETWEEN 1 AND 256),
 kind text NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
 body text NOT NULL CHECK (length(body) BETWEEN 1 AND 10000),
 occurred_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(conversation_id,owner_user_id) REFERENCES public.crm_whatsapp_conversations(id,owner_user_id),
 UNIQUE(owner_user_id,phone_number_id,provider_id), UNIQUE(id,owner_user_id)
);
CREATE TABLE public.crm_whatsapp_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL REFERENCES auth.users(id),
 conversation_id uuid NOT NULL, inbound_message_id uuid NOT NULL,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 4096),
 kind text NOT NULL CHECK(kind IN ('answer','handoff','stop')),
 policy_version text NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sending','accepted','uncertain','failed','cancelled')),
 provider_id text, approved_at timestamptz, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(conversation_id,owner_user_id) REFERENCES public.crm_whatsapp_conversations(id,owner_user_id),
 FOREIGN KEY(inbound_message_id,owner_user_id) REFERENCES public.crm_whatsapp_messages(id,owner_user_id),
 UNIQUE(inbound_message_id), UNIQUE(id,owner_user_id)
);
ALTER TABLE public.crm_whatsapp_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_whatsapp_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY crm_whatsapp_conversations_read ON public.crm_whatsapp_conversations FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY crm_whatsapp_messages_read ON public.crm_whatsapp_messages FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY crm_whatsapp_outbox_read ON public.crm_whatsapp_outbox FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
REVOKE ALL ON public.crm_whatsapp_conversations,public.crm_whatsapp_messages,public.crm_whatsapp_outbox FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.crm_whatsapp_conversations,public.crm_whatsapp_messages,public.crm_whatsapp_outbox TO authenticated;
GRANT SELECT ON public.crm_whatsapp_conversations,public.crm_whatsapp_messages,public.crm_whatsapp_outbox TO service_role;

CREATE FUNCTION public.crm_whatsapp_receive(p_owner uuid,p_phone text,p_customer text,p_provider text,p_name text,p_kind text,p_text text,p_occurred timestamptz,p_ad text,p_version bigint,p_state jsonb,p_handoff jsonb,p_reply text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v public.crm_whatsapp_conversations%ROWTYPE; old_message public.crm_whatsapp_messages%ROWTYPE; opportunity uuid; message_id uuid; outbox_id uuid; v_today date:=(now() AT TIME ZONE 'America/Guayaquil')::date; v_mode text:=p_state->>'mode';
BEGIN
 IF p_owner IS NULL OR p_phone !~ '^[0-9]+$' OR p_customer !~ '^[0-9]{8,15}$' OR length(p_provider) NOT BETWEEN 1 AND 256 OR length(p_text) NOT BETWEEN 1 AND 10000 OR length(p_kind) NOT BETWEEN 1 AND 40 OR length(p_name)>160 OR p_occurred IS NULL OR p_occurred>now()+interval '5 minutes' THEN RAISE EXCEPTION 'Invalid inbound data'; END IF;
 IF v_mode IS NULL OR v_mode NOT IN ('automatic','human','stopped') OR jsonb_typeof(p_state->'awaitingPiece') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_state->'medallionExplained') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid conversation state'; END IF;
 SELECT * INTO old_message FROM public.crm_whatsapp_messages WHERE owner_user_id=p_owner AND phone_number_id=p_phone AND provider_id=p_provider;
 IF FOUND THEN
  SELECT * INTO v FROM public.crm_whatsapp_conversations WHERE id=old_message.conversation_id AND owner_user_id=p_owner;
  IF v.customer_id<>p_customer OR old_message.body<>p_text OR old_message.kind<>p_kind OR old_message.occurred_at<>p_occurred THEN RAISE EXCEPTION 'Inbound ID reused'; END IF;
  SELECT id INTO outbox_id FROM public.crm_whatsapp_outbox WHERE inbound_message_id=old_message.id AND owner_user_id=p_owner;
  RETURN jsonb_build_object('duplicate',true,'conversation_id',v.id,'outbox_id',outbox_id);
 END IF;
 -- Serializes all messages for one owner/phone/customer, including the initial message.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text||':'||p_phone||':'||p_customer,0));
 SELECT * INTO v FROM public.crm_whatsapp_conversations WHERE owner_user_id=p_owner AND phone_number_id=p_phone AND customer_id=p_customer FOR UPDATE;
 IF NOT FOUND THEN
  IF p_version IS NOT NULL OR p_ad IS NULL OR p_ad !~ '^[0-9]+$' THEN RAISE EXCEPTION 'Conversation unavailable'; END IF;
  INSERT INTO public.crm_opportunities(owner_user_id,contact_name,phone,artwork,amount,source,ad_name,next_follow_up,next_action)
   VALUES(p_owner,coalesce(nullif(p_name,''),'Contacto de WhatsApp'),p_customer,coalesce(nullif(p_handoff->>'requestedPiece',''),'Medallón Sagrada Familia'),CASE WHEN (p_state->>'medallionExplained')::boolean THEN 285 ELSE NULL END,'Instagram','Sagrada Familia · anuncio de Instagram',v_today,'Revisar consulta de WhatsApp') RETURNING id INTO opportunity;
  INSERT INTO public.crm_whatsapp_conversations(owner_user_id,phone_number_id,customer_id,name,original_ad_id,opportunity_id,mode,latest_at)
   VALUES(p_owner,p_phone,p_customer,p_name,p_ad,opportunity,'automatic',p_occurred) RETURNING * INTO v;
 ELSE
  IF p_version IS NULL OR v.version<>p_version THEN RAISE EXCEPTION 'Conversation changed'; END IF;
 END IF;
 -- A human takeover or stop is never reversed by a stale automatic plan.
 IF v.mode IN ('human','stopped') AND v_mode<>v.mode THEN RAISE EXCEPTION 'Human control changed'; END IF;
 IF p_occurred<v.latest_at AND (v_mode<>v.mode OR p_handoff IS NOT NULL OR p_reply IS NOT NULL) THEN RAISE EXCEPTION 'Stale inbound plan'; END IF;
 INSERT INTO public.crm_whatsapp_messages(owner_user_id,conversation_id,phone_number_id,provider_id,kind,body,occurred_at)
  VALUES(p_owner,v.id,p_phone,p_provider,p_kind,p_text,p_occurred) RETURNING id INTO message_id;
 -- Do not send an older, still-unapproved draft after the customer has added context.
 IF p_occurred>=v.latest_at THEN
  UPDATE public.crm_whatsapp_outbox SET status='cancelled' WHERE conversation_id=v.id AND owner_user_id=p_owner AND status='draft';
 END IF;
 UPDATE public.crm_whatsapp_conversations SET mode=v_mode,awaiting_piece=(p_state->>'awaitingPiece')::boolean,medallion_explained=(p_state->>'medallionExplained')::boolean,needs_attention=needs_attention OR p_handoff IS NOT NULL,handoff_reason=CASE WHEN p_handoff IS NOT NULL THEN left(p_handoff->>'reason',1000) ELSE handoff_reason END,requested_piece=coalesce(p_handoff->>'requestedPiece',requested_piece),latest_at=greatest(latest_at,p_occurred),version=version+1 WHERE id=v.id AND owner_user_id=p_owner;
 IF nullif(p_handoff->>'requestedPiece','') IS NOT NULL AND EXISTS(SELECT 1 FROM public.crm_opportunities WHERE id=v.opportunity_id AND owner_user_id=p_owner AND artwork<>p_handoff->>'requestedPiece') THEN
  INSERT INTO public.crm_opportunities(owner_user_id,contact_name,phone,artwork,source,ad_name,next_follow_up,next_action)
   VALUES(p_owner,coalesce(nullif(p_name,''),nullif(v.name,''),'Contacto de WhatsApp'),p_customer,p_handoff->>'requestedPiece','Instagram','Sagrada Familia · anuncio de Instagram',v_today,'Requiere tu atención: otra obra solicitada') RETURNING id INTO opportunity;
  UPDATE public.crm_whatsapp_conversations SET opportunity_id=opportunity WHERE id=v.id AND owner_user_id=p_owner;
  v.opportunity_id:=opportunity;
 END IF;
 IF p_handoff IS NOT NULL THEN
  UPDATE public.crm_opportunities SET next_action='Requiere tu atención: '||left(p_handoff->>'reason',900),next_follow_up=v_today,artwork=coalesce(nullif(p_handoff->>'requestedPiece',''),artwork) WHERE id=v.opportunity_id AND owner_user_id=p_owner;
 END IF;
 IF p_reply IS NOT NULL AND length(p_reply)>0 THEN
  INSERT INTO public.crm_whatsapp_outbox(owner_user_id,conversation_id,inbound_message_id,body,kind,policy_version)
   VALUES(p_owner,v.id,message_id,p_reply,CASE WHEN v_mode='stopped' THEN 'stop' WHEN p_handoff IS NOT NULL THEN 'handoff' ELSE 'answer' END,'medallion-2026-11-01-15nov') RETURNING id INTO outbox_id;
 END IF;
 RETURN jsonb_build_object('duplicate',false,'conversation_id',v.id,'outbox_id',outbox_id);
END $$;
REVOKE ALL ON FUNCTION public.crm_whatsapp_receive(uuid,text,text,text,text,text,text,timestamptz,text,bigint,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_whatsapp_receive(uuid,text,text,text,text,text,text,timestamptz,text,bigint,jsonb,jsonb,text) TO service_role;
CREATE FUNCTION public.crm_whatsapp_takeover(p_id uuid,p_version bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicia sesión'; END IF;
 UPDATE public.crm_whatsapp_conversations SET mode=CASE WHEN mode='stopped' THEN mode ELSE 'human' END,needs_attention=false,awaiting_piece=false,version=version+1 WHERE id=p_id AND owner_user_id=auth.uid() AND version=p_version;
 IF NOT FOUND THEN RAISE EXCEPTION 'La conversación cambió; actualiza antes de atenderla'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.crm_whatsapp_takeover(uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_whatsapp_takeover(uuid,bigint) TO authenticated;

CREATE FUNCTION public.crm_whatsapp_claim_reply(p_owner uuid,p_id uuid,p_policy text,p_approved_after timestamptz,p_initial_review boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o public.crm_whatsapp_outbox%ROWTYPE; c public.crm_whatsapp_conversations%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.crm_whatsapp_outbox WHERE id=p_id AND owner_user_id=p_owner FOR UPDATE;
 IF NOT FOUND OR o.status<>'draft' THEN RETURN NULL; END IF;
 SELECT * INTO c FROM public.crm_whatsapp_conversations WHERE id=o.conversation_id AND owner_user_id=p_owner FOR UPDATE;
 IF p_approved_after IS NULL OR p_approved_after>now() OR o.created_at<p_approved_after OR o.policy_version<>p_policy OR c.latest_at<now()-interval '24 hours' OR (o.kind='answer' AND c.mode<>'automatic') OR (o.kind='handoff' AND (c.mode<>'human' OR NOT c.needs_attention)) OR (o.kind='stop' AND c.mode<>'stopped') THEN
  UPDATE public.crm_whatsapp_outbox SET status='cancelled' WHERE id=o.id; RETURN NULL;
 END IF;
 IF p_initial_review AND o.approved_at IS NULL AND (SELECT count(*) FROM public.crm_whatsapp_outbox WHERE owner_user_id=p_owner AND policy_version=p_policy AND status='accepted')<5 THEN RETURN NULL; END IF;
 UPDATE public.crm_whatsapp_outbox SET status='sending' WHERE id=o.id;
 RETURN jsonb_build_object('id',o.id,'body',o.body,'kind',o.kind,'recipient',c.customer_id,'phone_number_id',c.phone_number_id);
END $$;
REVOKE ALL ON FUNCTION public.crm_whatsapp_claim_reply(uuid,uuid,text,timestamptz,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_whatsapp_claim_reply(uuid,uuid,text,timestamptz,boolean) TO service_role;
CREATE FUNCTION public.crm_whatsapp_finish_reply(p_owner uuid,p_id uuid,p_status text,p_provider text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_status NOT IN ('accepted','uncertain','failed') OR length(p_provider)>256 OR (p_status='accepted' AND coalesce(length(p_provider),0)=0) THEN RAISE EXCEPTION 'Invalid outbound result'; END IF;
 UPDATE public.crm_whatsapp_outbox SET status=p_status,provider_id=p_provider WHERE id=p_id AND owner_user_id=p_owner AND status='sending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Outbound state changed'; END IF;
 IF p_status IN ('uncertain','failed') THEN
  UPDATE public.crm_whatsapp_conversations SET mode=CASE WHEN mode='stopped' THEN mode ELSE 'human' END,needs_attention=true,handoff_reason='No se pudo confirmar la respuesta automática',version=version+1 WHERE id=(SELECT conversation_id FROM public.crm_whatsapp_outbox WHERE id=p_id AND owner_user_id=p_owner) AND owner_user_id=p_owner;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.crm_whatsapp_finish_reply(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_whatsapp_finish_reply(uuid,uuid,text,text) TO service_role;
CREATE FUNCTION public.crm_whatsapp_review_reply(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicia sesión'; END IF;
 UPDATE public.crm_whatsapp_outbox SET approved_at=CASE WHEN status='draft' THEN now() ELSE approved_at END,reviewed_at=now() WHERE id=p_id AND owner_user_id=auth.uid() AND status IN ('draft','accepted');
 IF NOT FOUND THEN RAISE EXCEPTION 'La respuesta no está disponible para revisar'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.crm_whatsapp_review_reply(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_whatsapp_review_reply(uuid) TO authenticated;
COMMIT;

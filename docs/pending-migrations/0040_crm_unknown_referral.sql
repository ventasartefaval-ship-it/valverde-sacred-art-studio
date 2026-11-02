-- Correct missing-referral storage; no roles, grants, policies or ownership changes.
-- Unknown ad stays NULL and source WhatsApp. Existing ad attribution is preserved.
BEGIN;
ALTER TABLE public.crm_whatsapp_conversations ALTER COLUMN original_ad_id DROP NOT NULL;
CREATE OR REPLACE FUNCTION public.crm_whatsapp_receive(p_owner uuid, p_phone text, p_customer text, p_provider text, p_name text, p_kind text, p_text text, p_occurred timestamp with time zone, p_ad text, p_version bigint, p_state jsonb, p_handoff jsonb, p_reply text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  IF p_version IS NOT NULL OR (p_ad IS NOT NULL AND p_ad !~ '^[0-9]+$') THEN RAISE EXCEPTION 'Conversation unavailable'; END IF;
  INSERT INTO public.crm_opportunities(owner_user_id,contact_name,phone,artwork,amount,source,ad_name,next_follow_up,next_action)
   VALUES(p_owner,coalesce(nullif(p_name,''),'Contacto de WhatsApp'),p_customer,coalesce(nullif(p_handoff->>'requestedPiece',''),'Medallón Sagrada Familia'),CASE WHEN (p_state->>'medallionExplained')::boolean THEN 285 ELSE NULL END,CASE WHEN p_ad IS NULL THEN 'WhatsApp' ELSE 'Instagram' END,CASE WHEN p_ad IS NULL THEN '' ELSE 'Sagrada Familia · anuncio de Instagram' END,v_today,'Revisar consulta de WhatsApp') RETURNING id INTO opportunity;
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
   VALUES(p_owner,coalesce(nullif(p_name,''),nullif(v.name,''),'Contacto de WhatsApp'),p_customer,p_handoff->>'requestedPiece',CASE WHEN v.original_ad_id IS NULL THEN 'WhatsApp' ELSE 'Instagram' END,CASE WHEN v.original_ad_id IS NULL THEN '' ELSE 'Sagrada Familia · anuncio de Instagram' END,v_today,'Requiere tu atención: otra obra solicitada') RETURNING id INTO opportunity;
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
END $function$
;
-- Keep the existing function owner, ACL and every claim condition; change only the approved review count.
DO $review$
DECLARE definition text; updated text;
BEGIN
 definition:=pg_get_functiondef('public.crm_whatsapp_claim_reply(uuid,uuid,text,timestamptz,boolean)'::regprocedure);
 updated:=replace(definition,'status=''accepted'')<5 THEN','status=''accepted'')<2 THEN');
 IF updated=definition THEN
  IF position('status=''accepted'')<2 THEN' in definition)=0 THEN
   RAISE EXCEPTION 'Unexpected review function; no changes applied';
  END IF;
 ELSE EXECUTE updated;
 END IF;
END $review$;
COMMIT;


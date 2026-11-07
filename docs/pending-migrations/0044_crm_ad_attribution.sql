-- REVIEW ONLY. No production application or seeds. Existing receive/send logic is untouched.
BEGIN;
CREATE TABLE IF NOT EXISTS public.crm_ad_mappings (
 owner_user_id uuid NOT NULL, ad_id text NOT NULL CHECK(ad_id ~ '^[0-9]{1,40}$'),
 label text NOT NULL CHECK(length(label) BETWEEN 1 AND 240),
 ad_name text NOT NULL DEFAULT '' CHECK(length(ad_name)<=240),
 campaign_name text NOT NULL DEFAULT '' CHECK(length(campaign_name)<=240),
 PRIMARY KEY(owner_user_id,ad_id)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.crm_ad_mappings TO authenticated;
GRANT ALL ON public.crm_ad_mappings TO service_role;
ALTER TABLE public.crm_ad_mappings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_ad_mappings_owner ON public.crm_ad_mappings;
CREATE POLICY crm_ad_mappings_owner ON public.crm_ad_mappings TO authenticated USING(owner_user_id=auth.uid()) WITH CHECK(owner_user_id=auth.uid());
CREATE TABLE IF NOT EXISTS public.crm_ad_evidence (
 conversation_id uuid PRIMARY KEY, owner_user_id uuid NOT NULL,
 ad_id text, status text NOT NULL CHECK(status IN ('ad','missing','other','invalid','legacy')),
 referral jsonb NOT NULL DEFAULT '{}', provider_id text, occurred_at timestamptz,
 UNIQUE(conversation_id,owner_user_id),
 FOREIGN KEY(conversation_id,owner_user_id) REFERENCES public.crm_whatsapp_conversations(id,owner_user_id)
);
GRANT SELECT ON public.crm_ad_evidence TO authenticated;
GRANT ALL ON public.crm_ad_evidence TO service_role;
ALTER TABLE public.crm_ad_evidence ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_ad_evidence_owner ON public.crm_ad_evidence;
CREATE POLICY crm_ad_evidence_owner ON public.crm_ad_evidence FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE TABLE IF NOT EXISTS public.crm_ad_opportunity_links (
 opportunity_id uuid PRIMARY KEY, conversation_id uuid NOT NULL, owner_user_id uuid NOT NULL,
 FOREIGN KEY(opportunity_id,owner_user_id) REFERENCES public.crm_opportunities(id,owner_user_id),
 FOREIGN KEY(conversation_id,owner_user_id) REFERENCES public.crm_whatsapp_conversations(id,owner_user_id)
);
GRANT SELECT ON public.crm_ad_opportunity_links TO authenticated;
GRANT ALL ON public.crm_ad_opportunity_links TO service_role;
ALTER TABLE public.crm_ad_opportunity_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_ad_links_owner ON public.crm_ad_opportunity_links;
CREATE POLICY crm_ad_links_owner ON public.crm_ad_opportunity_links FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE OR REPLACE FUNCTION public.crm_capture_ad_origin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r jsonb := coalesce(nullif(current_setting('crm.referral',true),'')::jsonb,'{}');
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO public.crm_ad_evidence(conversation_id,owner_user_id,ad_id,status,referral,provider_id,occurred_at)
  VALUES(NEW.id,NEW.owner_user_id,NEW.original_ad_id,CASE WHEN r ? 'status' THEN r->>'status' ELSE 'legacy' END,r,nullif(current_setting('crm.provider',true),''),nullif(current_setting('crm.occurred',true),'')::timestamptz) ON CONFLICT DO NOTHING;
 END IF;
 INSERT INTO public.crm_ad_opportunity_links VALUES(NEW.opportunity_id,NEW.id,NEW.owner_user_id) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_capture_ad_origin ON public.crm_whatsapp_conversations;
CREATE TRIGGER crm_capture_ad_origin AFTER INSERT OR UPDATE OF opportunity_id ON public.crm_whatsapp_conversations FOR EACH ROW EXECUTE FUNCTION public.crm_capture_ad_origin();
-- Legacy attribution is only the ID already stored; never fabricate referral or timestamps.
INSERT INTO public.crm_ad_evidence(conversation_id,owner_user_id,ad_id,status) SELECT id,owner_user_id,original_ad_id,'legacy' FROM public.crm_whatsapp_conversations ON CONFLICT DO NOTHING;
INSERT INTO public.crm_ad_opportunity_links SELECT opportunity_id,id,owner_user_id FROM public.crm_whatsapp_conversations ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.crm_whatsapp_receive_attributed(p_owner uuid,p_phone text,p_customer text,p_provider text,p_name text,p_kind text,p_text text,p_occurred timestamptz,p_ad text,p_version bigint,p_state jsonb,p_handoff jsonb,p_reply text,p_referral jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF p_referral IS NULL OR jsonb_typeof(p_referral)<>'object' OR length(p_referral::text)>5000 OR p_referral->>'status' NOT IN ('ad','missing','other','invalid') OR p_referral->>'status' IS NULL THEN RAISE EXCEPTION 'Invalid referral'; END IF;
 IF (p_referral->>'status'='ad') IS DISTINCT FROM (p_ad IS NOT NULL) OR (p_ad IS NOT NULL AND (p_ad !~ '^[0-9]{1,40}$' OR p_referral->>'source_id' IS DISTINCT FROM p_ad)) THEN RAISE EXCEPTION 'Referral ID mismatch'; END IF;
 PERFORM set_config('crm.referral',p_referral::text,true);
 PERFORM set_config('crm.provider',p_provider,true);
 PERFORM set_config('crm.occurred',p_occurred::text,true);
 result := public.crm_whatsapp_receive(p_owner,p_phone,p_customer,p_provider,p_name,p_kind,p_text,p_occurred,p_ad,p_version,p_state,p_handoff,p_reply);
 PERFORM set_config('crm.referral','',true); PERFORM set_config('crm.provider','',true); PERFORM set_config('crm.occurred','',true);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.crm_whatsapp_receive_attributed(uuid,text,text,text,text,text,text,timestamptz,text,bigint,jsonb,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_whatsapp_receive_attributed(uuid,text,text,text,text,text,text,timestamptz,text,bigint,jsonb,jsonb,text,jsonb) TO service_role;
COMMIT;

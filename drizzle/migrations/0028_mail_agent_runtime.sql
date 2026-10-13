-- PENDIENTE: revisar y aplicar una sola vez antes de activar ZOHO_RUNTIME_MODE=production.
-- Exclusivo del servidor. No contiene políticas ni permisos de lectura para el navegador.
CREATE TABLE public.commercial_mail_runtime_state (
  kind text NOT NULL CHECK(kind IN ('pending','connection','approval')),
  entry_key text NOT NULL,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY(kind, entry_key)
);
CREATE INDEX commercial_mail_runtime_owner ON public.commercial_mail_runtime_state(owner_user_id,kind);
CREATE TABLE public.commercial_campaign_attempts (
  region text NOT NULL CHECK(region IN ('us','eu','in','au','jp','ca')),
  campaign_key text NOT NULL,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id),
  state text NOT NULL CHECK(state IN ('sending','accepted','unknown','rejected')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(region,campaign_key)
);
ALTER TABLE public.commercial_mail_runtime_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_campaign_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commercial_mail_runtime_state,public.commercial_campaign_attempts FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.commercial_mail_runtime_state,public.commercial_campaign_attempts TO service_role;

CREATE FUNCTION public.commercial_mail_runtime(p_operation text,p_owner uuid DEFAULT NULL,p_key text DEFAULT '',p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public,pg_temp AS $$
DECLARE result jsonb; claimed integer; provider text; region_key text; expires timestamptz;
BEGIN
  -- ACL es el límite principal. Esta comprobación adicional falla cerrada si se llama desde SQL con otro rol.
  IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'server only'; END IF;
  IF p_operation = 'health' THEN RETURN 'true'::jsonb; END IF;
  IF length(p_key) > 256 OR octet_length(p_payload::text) > 32768 THEN RAISE EXCEPTION 'invalid input'; END IF;
  IF p_operation NOT IN ('pending_take','attempt_get') AND p_owner IS NULL THEN RAISE EXCEPTION 'owner required'; END IF;
  IF p_operation IN ('pending_put','approval_put','connection_put') THEN
    expires := to_timestamp((p_payload->>'expires')::double precision / 1000);
    IF expires <= now() THEN RAISE EXCEPTION 'expired'; END IF;
  END IF;
  CASE p_operation
    WHEN 'pending_put' THEN
      DELETE FROM public.commercial_mail_runtime_state WHERE kind='pending' AND expires_at<=now();
      -- Sustituir intentos previos del mismo propietario impide acumulación de estados OAuth.
      PERFORM pg_advisory_xact_lock(hashtextextended('mail-pending:'||p_owner::text,0));
      DELETE FROM public.commercial_mail_runtime_state WHERE kind='pending' AND owner_user_id=p_owner;
      INSERT INTO public.commercial_mail_runtime_state VALUES('pending',p_key,p_owner,p_payload,expires);
    WHEN 'pending_take' THEN
      DELETE FROM public.commercial_mail_runtime_state WHERE kind='pending' AND entry_key=p_key
        AND payload->>'browser'=p_payload->>'browser' AND payload->>'region'=p_payload->>'region' AND expires_at>now()
        RETURNING payload INTO result;
      RETURN result;
    WHEN 'pending_delete' THEN
      DELETE FROM public.commercial_mail_runtime_state WHERE kind='pending' AND owner_user_id=p_owner;
    WHEN 'connection_put' THEN
      IF p_key NOT IN ('mail','campaigns') OR jsonb_typeof(p_payload->'encrypted') <> 'object' THEN RAISE EXCEPTION 'invalid connection'; END IF;
      INSERT INTO public.commercial_mail_runtime_state VALUES('connection',p_key||':'||p_owner::text,p_owner,p_payload,expires)
        ON CONFLICT(kind,entry_key) DO UPDATE SET payload=EXCLUDED.payload,expires_at=EXCLUDED.expires_at;
    WHEN 'connection_get' THEN
      SELECT payload INTO result FROM public.commercial_mail_runtime_state WHERE kind='connection'
        AND entry_key=p_key||':'||p_owner::text AND owner_user_id=p_owner AND payload->>'region'=p_payload->>'region' AND expires_at>now();
      RETURN result;
    WHEN 'connection_delete' THEN
      DELETE FROM public.commercial_mail_runtime_state WHERE kind='connection' AND entry_key=p_key||':'||p_owner::text AND owner_user_id=p_owner;
    WHEN 'approval_put' THEN
      IF p_payload->>'owner'<>p_owner::text THEN RAISE EXCEPTION 'invalid owner'; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('mail-approval:'||p_owner::text,0));
      DELETE FROM public.commercial_mail_runtime_state WHERE kind='approval' AND (owner_user_id=p_owner OR expires_at<=now());
      INSERT INTO public.commercial_mail_runtime_state VALUES('approval',p_key,p_owner,p_payload,expires);
    WHEN 'approval_take' THEN
      DELETE FROM public.commercial_mail_runtime_state WHERE kind='approval' AND entry_key=p_key AND owner_user_id=p_owner
        AND payload->>'region'=p_payload->>'region' AND expires_at>now() RETURNING payload INTO result;
      RETURN result;
    WHEN 'approval_delete' THEN
      DELETE FROM public.commercial_mail_runtime_state WHERE kind='approval' AND owner_user_id=p_owner;
    WHEN 'attempt_get' THEN
      SELECT payload INTO result FROM public.commercial_campaign_attempts WHERE region=p_payload->>'region' AND campaign_key=p_key;
      RETURN result;
    WHEN 'attempt_claim' THEN
      IF p_payload->>'owner'<>p_owner::text OR p_payload->>'state'<>'sending' OR p_payload->>'campaignKey'<>p_key THEN RAISE EXCEPTION 'invalid attempt'; END IF;
      -- El índice único se reclama ANTES de invocar Zoho; no hay ventana entre procesos.
      INSERT INTO public.commercial_campaign_attempts(region,campaign_key,owner_user_id,state,payload)
        VALUES(p_payload->>'region',p_key,p_owner,'sending',p_payload) ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS claimed=ROW_COUNT;
      RETURN to_jsonb(claimed=1);
    WHEN 'attempt_finish' THEN
      IF p_payload->>'state' NOT IN ('accepted','unknown','rejected') THEN RAISE EXCEPTION 'invalid result'; END IF;
      UPDATE public.commercial_campaign_attempts SET state=p_payload->>'state',payload=p_payload,updated_at=now()
        WHERE region=p_payload->>'region' AND campaign_key=p_key AND owner_user_id=p_owner AND state='sending'
        AND payload->>'startedAt'=p_payload->>'startedAt';
      GET DIAGNOSTICS claimed=ROW_COUNT;
      IF claimed<>1 THEN RAISE EXCEPTION 'attempt not claimed'; END IF;
    ELSE RAISE EXCEPTION 'unsupported operation';
  END CASE;
  RETURN 'null'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.commercial_mail_runtime(text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_mail_runtime(text,uuid,text,jsonb) TO service_role;

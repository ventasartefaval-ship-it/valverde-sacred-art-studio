BEGIN;
CREATE TABLE public.meta_private_runtime (
 kind text NOT NULL CHECK(kind IN ('pending','connection')),
 entry_key text NOT NULL,
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 payload jsonb NOT NULL,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(kind,entry_key)
);
ALTER TABLE public.meta_private_runtime ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_private_runtime FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.meta_private_runtime TO service_role;
CREATE FUNCTION public.meta_private_runtime_rpc(p_operation text,p_owner uuid DEFAULT NULL,p_key text DEFAULT '',p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; expiry timestamptz;
BEGIN
 IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'server only'; END IF;
 IF p_operation='health' THEN RETURN 'true'::jsonb; END IF;
 IF length(p_key)>256 OR octet_length(p_payload::text)>32768 THEN RAISE EXCEPTION 'invalid input'; END IF;
 IF p_operation<>'pending_take' AND p_owner IS NULL THEN RAISE EXCEPTION 'owner required'; END IF;
 IF p_operation IN ('pending_put','connection_put') THEN
  expiry:=to_timestamp((p_payload->>'expires')::double precision/1000);
  IF expiry IS NULL OR expiry<=now() THEN RAISE EXCEPTION 'expired'; END IF;
 END IF;
 CASE p_operation
 WHEN 'pending_put' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('meta:'||p_owner::text,0));
  DELETE FROM public.meta_private_runtime WHERE kind='pending' AND (owner_user_id=p_owner OR expires_at<=now());
  INSERT INTO public.meta_private_runtime VALUES('pending',p_key,p_owner,p_payload,expiry);
 WHEN 'pending_take' THEN
  DELETE FROM public.meta_private_runtime WHERE kind='pending' AND entry_key=p_key AND expires_at>now() AND payload->>'browser'=p_payload->>'browser' RETURNING payload INTO result;
 WHEN 'connection_put' THEN
  IF p_key<>p_owner::text THEN RAISE EXCEPTION 'owner mismatch'; END IF;
  INSERT INTO public.meta_private_runtime VALUES('connection',p_key,p_owner,p_payload,expiry)
   ON CONFLICT(kind,entry_key) DO UPDATE SET payload=excluded.payload,expires_at=excluded.expires_at;
 WHEN 'connection_get' THEN
  SELECT payload INTO result FROM public.meta_private_runtime WHERE kind='connection' AND entry_key=p_owner::text AND owner_user_id=p_owner AND expires_at>now();
 WHEN 'disconnect' THEN
  DELETE FROM public.meta_private_runtime WHERE owner_user_id=p_owner;
 ELSE RAISE EXCEPTION 'operation unavailable';
 END CASE;
 RETURN coalesce(result,'null'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.meta_private_runtime_rpc(text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.meta_private_runtime_rpc(text,uuid,text,jsonb) TO service_role;
COMMIT;

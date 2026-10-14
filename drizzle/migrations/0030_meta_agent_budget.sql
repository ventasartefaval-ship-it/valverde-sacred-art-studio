BEGIN;
CREATE TABLE public.meta_agent_monthly_usage (
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 usage_month date NOT NULL,
 reserved_microusd bigint NOT NULL DEFAULT 0 CHECK(reserved_microusd>=0),
 requests integer NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_user_id,usage_month)
);
ALTER TABLE public.meta_agent_monthly_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_agent_monthly_usage FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.meta_agent_monthly_usage TO service_role;
CREATE FUNCTION public.meta_agent_reserve_budget(p_owner uuid,p_amount_microusd bigint,p_limit_microusd bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE accepted bigint; month_start date := date_trunc('month',now() AT TIME ZONE 'America/Guayaquil')::date;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'server only'; END IF;
 IF p_owner IS NULL OR p_amount_microusd IS NULL OR p_amount_microusd<=0 OR p_limit_microusd IS NULL OR p_limit_microusd<=0 OR p_limit_microusd>5000000 THEN RAISE EXCEPTION 'invalid budget'; END IF;
 IF p_amount_microusd>p_limit_microusd THEN RETURN false; END IF;
 INSERT INTO public.meta_agent_monthly_usage AS u VALUES(p_owner,month_start,p_amount_microusd,1)
 ON CONFLICT(owner_user_id,usage_month) DO UPDATE
 SET reserved_microusd=u.reserved_microusd+excluded.reserved_microusd,requests=u.requests+1
 WHERE u.reserved_microusd+excluded.reserved_microusd<=p_limit_microusd
 RETURNING reserved_microusd INTO accepted;
 RETURN accepted IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.meta_agent_reserve_budget(uuid,bigint,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.meta_agent_reserve_budget(uuid,bigint,bigint) TO service_role;
COMMIT;

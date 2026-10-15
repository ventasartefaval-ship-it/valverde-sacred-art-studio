BEGIN;
CREATE TABLE public.meta_agent_budget_requests (
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 usage_month date NOT NULL,
 reserved_microusd bigint NOT NULL CHECK(reserved_microusd>0),
 consumed_bound_microusd bigint CHECK(consumed_bound_microusd>=0 AND consumed_bound_microusd<=reserved_microusd),
 PRIMARY KEY(owner_user_id,request_id)
);
ALTER TABLE public.meta_agent_budget_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_agent_budget_requests FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.meta_agent_budget_requests TO service_role;
CREATE FUNCTION public.meta_agent_reserve_request(p_owner uuid,p_request uuid,p_amount_microusd bigint,p_limit_microusd bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' OR p_request IS NULL THEN RAISE EXCEPTION 'server only'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text||p_request::text,0));
 IF EXISTS(SELECT 1 FROM public.meta_agent_budget_requests WHERE owner_user_id=p_owner AND request_id=p_request) THEN RETURN false; END IF;
 IF NOT public.meta_agent_reserve_budget(p_owner,p_amount_microusd,p_limit_microusd) THEN RETURN false; END IF;
 INSERT INTO public.meta_agent_budget_requests(owner_user_id,request_id,usage_month,reserved_microusd)
 VALUES(p_owner,p_request,date_trunc('month',now() AT TIME ZONE 'America/Guayaquil')::date,p_amount_microusd);
 RETURN true;
END $$;
CREATE FUNCTION public.meta_agent_settle_request(p_owner uuid,p_request uuid,p_consumed_bound_microusd bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.meta_agent_budget_requests; difference bigint;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'server only'; END IF;
 SELECT * INTO r FROM public.meta_agent_budget_requests WHERE owner_user_id=p_owner AND request_id=p_request FOR UPDATE;
 IF NOT FOUND OR r.consumed_bound_microusd IS NOT NULL THEN RETURN false; END IF;
 IF p_consumed_bound_microusd IS NULL OR p_consumed_bound_microusd<0 OR p_consumed_bound_microusd>r.reserved_microusd THEN RAISE EXCEPTION 'invalid usage'; END IF;
 difference := r.reserved_microusd-p_consumed_bound_microusd;
 UPDATE public.meta_agent_monthly_usage SET reserved_microusd=reserved_microusd-difference
 WHERE owner_user_id=p_owner AND usage_month=r.usage_month AND reserved_microusd>=difference;
 IF NOT FOUND THEN RAISE EXCEPTION 'invalid monthly reserve'; END IF;
 UPDATE public.meta_agent_budget_requests SET consumed_bound_microusd=p_consumed_bound_microusd WHERE owner_user_id=p_owner AND request_id=p_request;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.meta_agent_reserve_request(uuid,uuid,bigint,bigint),public.meta_agent_settle_request(uuid,uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.meta_agent_reserve_request(uuid,uuid,bigint,bigint),public.meta_agent_settle_request(uuid,uuid,bigint) TO service_role;
COMMIT;

-- Automatic clock for simulation only. Does not relax CHECK (dry_run).
CREATE TABLE IF NOT EXISTS public.crm_follow_up_clock_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_user_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('running', 'ok', 'paused', 'blocked', 'error')),
  result jsonb NOT NULL DEFAULT '{}'::jsonb
);
GRANT SELECT ON public.crm_follow_up_clock_runs TO authenticated;
GRANT ALL ON public.crm_follow_up_clock_runs TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.crm_follow_up_clock_runs_id_seq TO service_role;
ALTER TABLE public.crm_follow_up_clock_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_clock_owner_read ON public.crm_follow_up_clock_runs;
CREATE POLICY crm_clock_owner_read ON public.crm_follow_up_clock_runs
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid());
CREATE INDEX IF NOT EXISTS crm_clock_owner_recent
  ON public.crm_follow_up_clock_runs(owner_user_id, started_at DESC);

CREATE OR REPLACE FUNCTION public.crm_follow_up_simulation_clock(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id bigint; v_result jsonb; v_status text;
BEGIN
  -- Same transaction lock as the tick: concurrent manual/background runs cannot overlap.
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-follow-up:' || p_owner::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.crm_follow_up_rules WHERE owner_user_id = p_owner) THEN
    RETURN jsonb_build_object('status', 'blocked');
  END IF;
  INSERT INTO public.crm_follow_up_clock_runs(owner_user_id, status)
    VALUES (p_owner, 'running') RETURNING id INTO v_id;
  -- This job must never become a live sender, even after a future live-mode migration.
  IF NOT EXISTS (SELECT 1 FROM public.crm_follow_up_rules
    WHERE owner_user_id = p_owner AND dry_run) THEN
    v_status := 'blocked';
    v_result := jsonb_build_object('status', 'blocked', 'reason', 'simulation_required');
  ELSE
    BEGIN
      v_result := public.crm_follow_up_tick(p_owner, now());
      v_status := CASE WHEN v_result->>'status' = 'paused' THEN 'paused' ELSE 'ok' END;
    EXCEPTION WHEN OTHERS THEN
      -- Do not expose customer data or SQL error messages in the panel.
      v_status := 'error';
      v_result := jsonb_build_object('status', 'error', 'code', SQLSTATE);
    END;
  END IF;
  UPDATE public.crm_follow_up_clock_runs SET status = v_status,
    result = v_result, finished_at = now() WHERE id = v_id;
  RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.crm_follow_up_simulation_clock(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_follow_up_simulation_clock(uuid) TO service_role;
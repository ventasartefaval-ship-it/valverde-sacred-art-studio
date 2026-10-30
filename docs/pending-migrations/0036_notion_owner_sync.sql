-- REVIEW ONLY. Apply AFTER 0035, independently of the old Drizzle journal.
-- No real rows inserted here; ownership binding requires separate owner approval.
BEGIN;
CREATE TABLE IF NOT EXISTS public.notion_connection_owners (
  connection_id text PRIMARY KEY,
  owner_user_id uuid NOT NULL,
  target_page_id text NOT NULL,
  database_id text NOT NULL,
  data_source_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  writes_approved_at timestamptz,
  verified_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.notion_connection_owners FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notion_connection_owners TO authenticated;
GRANT ALL ON public.notion_connection_owners TO service_role;
ALTER TABLE public.notion_connection_owners ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notion_connection_owner_read ON public.notion_connection_owners;
CREATE POLICY notion_connection_owner_read ON public.notion_connection_owners
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.notion_task_links (
  note_id uuid PRIMARY KEY REFERENCES public.work_notes(id),
  owner_user_id uuid NOT NULL,
  connection_id text NOT NULL REFERENCES public.notion_connection_owners(connection_id),
  data_source_id text NOT NULL,
  page_id text,
  state text NOT NULL DEFAULT 'idle' CHECK (state IN ('idle','creating','unknown','synced')),
  lock_id uuid,
  locked_until timestamptz,
  synced_hash text,
  remote_edited_at timestamptz,
  synced_at timestamptz,
  url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, page_id)
);
REVOKE ALL ON public.notion_task_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notion_task_links TO authenticated;
GRANT ALL ON public.notion_task_links TO service_role;
ALTER TABLE public.notion_task_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notion_task_link_read ON public.notion_task_links;
CREATE POLICY notion_task_link_read ON public.notion_task_links
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid());

-- RPCs enforce the protected binding and own active task; no client can fabricate
-- grants, sync receipts or change another owner's connection/target.
CREATE OR REPLACE FUNCTION public.claim_notion_task(p_note uuid, p_connection text, p_lock uuid)
RETURNS SETOF public.notion_task_links LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE binding public.notion_connection_owners;
BEGIN
  SELECT * INTO binding FROM public.notion_connection_owners
    WHERE connection_id = p_connection AND owner_user_id = auth.uid()
      AND enabled AND writes_approved_at IS NOT NULL;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.work_notes
    WHERE id = p_note AND owner_user_id = auth.uid() AND kind = 'Pendiente'
      AND NOT archived AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Notion owner approval or active own task required' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.notion_task_links(note_id,owner_user_id,connection_id,data_source_id)
    VALUES(p_note,auth.uid(),p_connection,binding.data_source_id) ON CONFLICT(note_id) DO NOTHING;
  RETURN QUERY UPDATE public.notion_task_links SET lock_id=p_lock,
    locked_until=now()+interval '5 minutes',updated_at=now()
    WHERE note_id=p_note AND owner_user_id=auth.uid() AND connection_id=p_connection
      AND data_source_id=binding.data_source_id AND (locked_until IS NULL OR locked_until<now())
    RETURNING *;
END $$;
-- SECURITY DEFINER RPCs are callable by backend only. The handler verifies the
-- session then uses admin for the lock/receipt, never to authorize the owner.
REVOKE ALL ON FUNCTION public.claim_notion_task(uuid,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notion_task(uuid,text,uuid) TO service_role;

-- Because the backend service role has no auth.uid(), use a backend-only claim
-- whose owner argument comes exclusively from the verified handler session.
CREATE OR REPLACE FUNCTION public.claim_notion_task_server(p_owner uuid,p_note uuid,p_connection text,p_lock uuid)
RETURNS SETOF public.notion_task_links LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE binding public.notion_connection_owners;
BEGIN
  SELECT * INTO binding FROM public.notion_connection_owners WHERE connection_id=p_connection
    AND owner_user_id=p_owner AND enabled AND writes_approved_at IS NOT NULL;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.work_notes WHERE id=p_note
    AND owner_user_id=p_owner AND kind='Pendiente' AND NOT archived AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Notion owner approval or active own task required' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.notion_task_links(note_id,owner_user_id,connection_id,data_source_id)
    VALUES(p_note,p_owner,p_connection,binding.data_source_id) ON CONFLICT(note_id) DO NOTHING;
  RETURN QUERY UPDATE public.notion_task_links SET lock_id=p_lock,locked_until=now()+interval '5 minutes',updated_at=now()
    WHERE note_id=p_note AND owner_user_id=p_owner AND connection_id=p_connection
      AND data_source_id=binding.data_source_id AND (locked_until IS NULL OR locked_until<now()) RETURNING *;
END $$;
REVOKE ALL ON FUNCTION public.claim_notion_task_server(uuid,uuid,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notion_task_server(uuid,uuid,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.finish_notion_task_server(
  p_owner uuid,p_note uuid,p_lock uuid,p_version timestamptz,p_page text,p_url text,
  p_remote_edited timestamptz,p_hash text,p_pull jsonb DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n public.work_notes;
BEGIN
  PERFORM 1 FROM public.notion_task_links l WHERE note_id=p_note AND owner_user_id=p_owner
    AND lock_id=p_lock AND locked_until>now()
    AND EXISTS (SELECT 1 FROM public.notion_connection_owners b WHERE b.connection_id=l.connection_id
      AND b.owner_user_id=p_owner AND b.data_source_id=l.data_source_id AND b.enabled AND b.writes_approved_at IS NOT NULL)
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO n FROM public.work_notes WHERE id=p_note AND owner_user_id=p_owner
    AND kind='Pendiente' AND NOT archived AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR n.updated_at IS DISTINCT FROM p_version THEN RETURN false; END IF;
  IF p_pull IS NOT NULL THEN
    UPDATE public.work_notes SET title=p_pull->>'title',content=p_pull->>'content',
      status=p_pull->>'status',priority=p_pull->>'priority',
      due_date=nullif(p_pull->>'due_date','')::date WHERE id=p_note AND owner_user_id=p_owner;
  END IF;
  UPDATE public.notion_task_links SET page_id=p_page,url=p_url,remote_edited_at=p_remote_edited,
    synced_hash=p_hash,synced_at=now(),state='synced',updated_at=now()
    WHERE note_id=p_note AND owner_user_id=p_owner AND lock_id=p_lock;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_notion_task_server(uuid,uuid,uuid,timestamptz,text,text,timestamptz,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_notion_task_server(uuid,uuid,uuid,timestamptz,text,text,timestamptz,text,jsonb) TO service_role;
COMMIT;
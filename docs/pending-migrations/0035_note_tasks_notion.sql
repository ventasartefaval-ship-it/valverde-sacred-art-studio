-- PENDING REVIEW — not applied to any shared database.
-- Task tracking for Notas y pendientes plus opt-in Notion sync state.
-- Additive and idempotent: existing notes keep title, content, kind, dates and owner.
-- Existing status/priority may stay NULL: the app infers legacy values without
-- updating any original row, timestamp or optimistic-lock version.
BEGIN;

ALTER TABLE public.work_notes
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS priority text,
  ADD COLUMN IF NOT EXISTS project_id uuid,
  ADD COLUMN IF NOT EXISTS client_id uuid,
  ADD COLUMN IF NOT EXISTS notion_sync_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notion_page_id text,
  ADD COLUMN IF NOT EXISTS notion_url text,
  ADD COLUMN IF NOT EXISTS notion_synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS notion_remote_edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS notion_synced_hash text,
  ADD COLUMN IF NOT EXISTS notion_sync_error text,
  ADD COLUMN IF NOT EXISTS notion_conflict jsonb;

-- No backfill UPDATE: notes_updated_at must not fire for existing notes.
ALTER TABLE public.work_notes ALTER COLUMN status DROP NOT NULL;
ALTER TABLE public.work_notes ALTER COLUMN status DROP DEFAULT;
ALTER TABLE public.work_notes ALTER COLUMN priority SET DEFAULT 'Media';
ALTER TABLE public.work_notes ALTER COLUMN priority DROP NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_notes_status_check') THEN
    ALTER TABLE public.work_notes ADD CONSTRAINT work_notes_status_check
      CHECK (status IN ('Pendiente','En proceso','Completado'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_notes_priority_check') THEN
    ALTER TABLE public.work_notes ADD CONSTRAINT work_notes_priority_check
      CHECK (priority IN ('Alta','Media','Baja'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_notes_project_fk') THEN
    ALTER TABLE public.work_notes ADD CONSTRAINT work_notes_project_fk
      FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_notes_client_fk') THEN
    ALTER TABLE public.work_notes ADD CONSTRAINT work_notes_client_fk
      FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Keeps `completed` (older app versions) and `status` consistent, and only allows
-- links to the same owner's projects and clients.
CREATE OR REPLACE FUNCTION public.work_notes_task_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.completed := NEW.status = 'Completado';
  ELSIF TG_OP = 'UPDATE' AND NEW.completed IS DISTINCT FROM OLD.completed THEN
    NEW.status := CASE WHEN NEW.completed THEN 'Completado' ELSE 'Pendiente' END;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.completed THEN NEW.status := 'Completado';
    ELSIF NEW.status = 'Completado' THEN NEW.completed := true; END IF;
  END IF;
  IF NEW.status IS NULL THEN
    NEW.status := CASE WHEN NEW.completed THEN 'Completado' ELSE 'Pendiente' END;
  END IF;
  IF NEW.priority IS NULL THEN NEW.priority := 'Media'; END IF;
  IF NEW.kind = 'Nota' THEN
    NEW.status := 'Pendiente'; NEW.completed := false;
  END IF;
  IF NEW.project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.projects p WHERE p.id = NEW.project_id AND p.owner_user_id = NEW.owner_user_id
  ) THEN RAISE EXCEPTION 'project not owned' USING ERRCODE = '42501'; END IF;
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clients c WHERE c.id = NEW.client_id AND c.owner_user_id = NEW.owner_user_id
  ) THEN RAISE EXCEPTION 'client not owned' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS work_notes_task_guard ON public.work_notes;
CREATE TRIGGER work_notes_task_guard BEFORE INSERT OR UPDATE ON public.work_notes
  FOR EACH ROW EXECUTE FUNCTION public.work_notes_task_guard();

CREATE INDEX IF NOT EXISTS work_notes_owner_task_idx
  ON public.work_notes (owner_user_id, status, due_date);

-- One private Notion target per owner. The server also requires the configured
-- integration owner and a verified email before any Notion call.
CREATE TABLE IF NOT EXISTS public.notion_sync_settings (
  owner_user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  database_id text NOT NULL,
  data_source_id text NOT NULL,
  target_title text NOT NULL DEFAULT '',
  status_type text NOT NULL DEFAULT 'select' CHECK (status_type IN ('select','status')),
  consent_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.notion_sync_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.notion_sync_settings TO authenticated;
GRANT ALL ON public.notion_sync_settings TO service_role;
ALTER TABLE public.notion_sync_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notion_settings_select ON public.notion_sync_settings;
DROP POLICY IF EXISTS notion_settings_insert ON public.notion_sync_settings;
DROP POLICY IF EXISTS notion_settings_update ON public.notion_sync_settings;
CREATE POLICY notion_settings_select ON public.notion_sync_settings FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid());
CREATE POLICY notion_settings_insert ON public.notion_sync_settings FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY notion_settings_update ON public.notion_sync_settings FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
DROP TRIGGER IF EXISTS notion_settings_updated_at ON public.notion_sync_settings;
CREATE TRIGGER notion_settings_updated_at BEFORE UPDATE ON public.notion_sync_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
-- No DELETE grant: disconnecting never destroys local or remote tasks.

COMMIT;

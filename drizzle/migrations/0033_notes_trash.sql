-- Recoverable trash only. Existing contents, state and owner policies are retained.
ALTER TABLE public.work_notes ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE INDEX IF NOT EXISTS work_notes_owner_trash_idx
 ON public.work_notes (owner_user_id, deleted_at);
-- No DELETE grant, permanent purge, scheduled deletion or new public access.

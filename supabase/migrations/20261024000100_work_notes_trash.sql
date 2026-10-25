-- Recoverable trash for work notes. No rows or attachments are physically deleted.
alter table public.work_notes
  add column if not exists deleted_at timestamptz null;

create index if not exists work_notes_deleted_at_idx
  on public.work_notes (deleted_at)
  where deleted_at is not null;

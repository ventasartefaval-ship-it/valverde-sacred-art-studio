-- Bucket work-note-attachments is provisioned privately through the Storage API (20 MB).
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.buckets WHERE id='work-note-attachments' AND public) THEN
  RAISE EXCEPTION 'The note attachments bucket must remain private.';
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.work_note_attachments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 note_id uuid NOT NULL REFERENCES public.work_notes(id) ON DELETE RESTRICT,
 path text NOT NULL, original_name text NOT NULL CHECK(length(original_name) BETWEEN 1 AND 512),
 mime_type text NOT NULL CHECK(mime_type IN ('image/jpeg','application/pdf','application/msword',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/plain','text/csv')),
 size_bytes bigint NOT NULL CHECK(size_bytes > 0 AND size_bytes <= 20971520),
 content_hash text NOT NULL CHECK(content_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(path = owner_user_id::text || '/' || note_id::text || '/' || content_hash ||
  CASE mime_type WHEN 'image/jpeg' THEN '.jpg' WHEN 'application/pdf' THEN '.pdf'
   WHEN 'application/msword' THEN '.doc'
   WHEN 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' THEN '.docx'
   WHEN 'application/vnd.ms-excel' THEN '.xls'
   WHEN 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' THEN '.xlsx'
   WHEN 'text/plain' THEN '.txt' WHEN 'text/csv' THEN '.csv' END),
 UNIQUE(owner_user_id,note_id,content_hash)
);
REVOKE ALL ON public.work_note_attachments FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.work_note_attachments TO authenticated;
GRANT ALL ON public.work_note_attachments TO service_role;
ALTER TABLE public.work_note_attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS note_attachments_select ON public.work_note_attachments;
CREATE POLICY note_attachments_select ON public.work_note_attachments FOR SELECT TO authenticated
 USING(owner_user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.work_notes n WHERE n.id=note_id AND n.owner_user_id=auth.uid()));
DROP POLICY IF EXISTS note_attachments_insert ON public.work_note_attachments;
CREATE POLICY note_attachments_insert ON public.work_note_attachments FOR INSERT TO authenticated
 WITH CHECK(owner_user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.work_notes n WHERE n.id=note_id AND n.owner_user_id=auth.uid() AND n.deleted_at IS NULL));
DROP POLICY IF EXISTS note_attachment_objects_insert ON storage.objects;
CREATE POLICY note_attachment_objects_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='work-note-attachments' AND split_part(name,'/',1)=auth.uid()::text
  AND EXISTS(SELECT 1 FROM public.work_notes n WHERE n.id::text=split_part(name,'/',2) AND n.owner_user_id=auth.uid() AND n.deleted_at IS NULL));
DROP POLICY IF EXISTS note_attachment_objects_select ON storage.objects;
CREATE POLICY note_attachment_objects_select ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id='work-note-attachments' AND split_part(name,'/',1)=auth.uid()::text
  AND EXISTS(SELECT 1 FROM public.work_notes n WHERE n.id::text=split_part(name,'/',2) AND n.owner_user_id=auth.uid()));
-- No public access, AI indexing, UPDATE/DELETE policy or file purge. Trash retains attachments.

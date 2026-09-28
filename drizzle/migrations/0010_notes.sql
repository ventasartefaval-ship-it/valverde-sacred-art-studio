CREATE TABLE public.work_notes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 title text NOT NULL CHECK(length(btrim(title)) > 0),
 content text NOT NULL DEFAULT '',
 kind text NOT NULL DEFAULT 'Nota' CHECK(kind IN ('Nota','Pendiente')),
 due_date date,
 completed boolean NOT NULL DEFAULT false,
 archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(kind = 'Pendiente' OR (NOT completed AND due_date IS NULL))
);
ALTER TABLE public.work_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.work_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.work_notes TO authenticated;
GRANT ALL ON public.work_notes TO service_role;
CREATE POLICY notes_select ON public.work_notes FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY notes_insert ON public.work_notes FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid());
CREATE POLICY notes_update ON public.work_notes FOR UPDATE TO authenticated USING(owner_user_id=auth.uid()) WITH CHECK(owner_user_id=auth.uid());
CREATE TRIGGER notes_updated_at BEFORE UPDATE ON public.work_notes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Base de conocimiento independiente. No modifica tablas operativas ni inserta ejemplos.
CREATE TABLE public.valverde_knowledge (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL DEFAULT auth.uid(),
  title TEXT NOT NULL CHECK (length(btrim(title)) > 0),
  category TEXT NOT NULL CHECK (category IN ('Procedimiento', 'Criterio técnico', 'Experiencia', 'Error', 'Solución', 'Regla aprendida')),
  content TEXT NOT NULL CHECK (length(btrim(content)) > 0),
  context TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  source TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Borrador' CHECK (status IN ('Borrador', 'Validado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'Validado' OR length(btrim(source)) > 0)
);
ALTER TABLE public.valverde_knowledge ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.valverde_knowledge FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.valverde_knowledge TO authenticated;
GRANT ALL ON public.valverde_knowledge TO service_role;
CREATE POLICY "own knowledge select" ON public.valverde_knowledge FOR SELECT TO authenticated USING (owner_user_id = auth.uid());
CREATE POLICY "own knowledge insert" ON public.valverde_knowledge FOR INSERT TO authenticated WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY "own knowledge update" ON public.valverde_knowledge FOR UPDATE TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE INDEX valverde_knowledge_owner_status_idx ON public.valverde_knowledge (owner_user_id, status);
CREATE TRIGGER valverde_knowledge_updated_at BEFORE UPDATE ON public.valverde_knowledge FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

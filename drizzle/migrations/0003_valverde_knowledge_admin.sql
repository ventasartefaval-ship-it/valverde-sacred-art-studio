-- Administración de conocimientos; conserva entradas anteriores sin inventar autores.
ALTER TABLE public.valverde_knowledge
  ADD COLUMN author TEXT NOT NULL DEFAULT '',
  ADD COLUMN knowledge_date DATE;
UPDATE public.valverde_knowledge SET knowledge_date = (created_at AT TIME ZONE 'America/Guayaquil')::date;
ALTER TABLE public.valverde_knowledge ALTER COLUMN knowledge_date SET DEFAULT (now() AT TIME ZONE 'America/Guayaquil')::date;
ALTER TABLE public.valverde_knowledge ALTER COLUMN knowledge_date SET NOT NULL;

-- NOT VALID permite conservar categorías históricas sin asignarles un significado nuevo.
-- Se exige una categoría vigente al guardar cualquier cambio de una entrada anterior.
ALTER TABLE public.valverde_knowledge DROP CONSTRAINT valverde_knowledge_category_check;
ALTER TABLE public.valverde_knowledge ADD CONSTRAINT valverde_knowledge_category_check
  CHECK (category IN ('Procedimiento', 'Error', 'Precios', 'Calidad', 'Ventas', 'Clientes')) NOT VALID;
UPDATE public.valverde_knowledge SET status = 'Borrador'
WHERE status = 'Validado' AND category IN ('Procedimiento', 'Error', 'Precios', 'Calidad', 'Ventas', 'Clientes');
ALTER TABLE public.valverde_knowledge ADD CONSTRAINT valverde_knowledge_author_check
  CHECK (length(btrim(author)) > 0) NOT VALID;
-- Registros históricos con categorías retiradas se mantienen intactos. El asistente solo
-- recupera categorías vigentes y completas, además del estado validado.
GRANT DELETE ON public.valverde_knowledge TO authenticated;
CREATE POLICY "own knowledge delete" ON public.valverde_knowledge
  FOR DELETE TO authenticated USING (owner_user_id = auth.uid());

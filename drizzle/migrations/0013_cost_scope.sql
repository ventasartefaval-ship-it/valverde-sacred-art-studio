BEGIN;
ALTER TABLE public.cost_entries ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'production';
ALTER TABLE public.cost_entries ADD CONSTRAINT cost_entries_scope_check CHECK (scope IN ('production', 'operating'));
ALTER TABLE public.cost_entries ADD CONSTRAINT operating_cost_without_project CHECK (scope <> 'operating' OR (project_id IS NULL AND stage = ''));
COMMIT;

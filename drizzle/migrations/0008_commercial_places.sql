-- Módulo independiente; no altera clientes, vendedores, proyectos ni comisiones.
CREATE TABLE public.commercial_places (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 source_id text,
 name text NOT NULL CHECK (length(btrim(name)) > 0),
 vicariate text NOT NULL DEFAULT '', sector text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '',
 maps_url text NOT NULL DEFAULT '', source_url text NOT NULL DEFAULT '',
 latitude double precision, longitude double precision,
 seller_id text NOT NULL DEFAULT '', client_id text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Pendiente' CHECK (status IN ('Pendiente','Visitada','Seguimiento')),
 notes text NOT NULL DEFAULT '', next_visit date,
 visits jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(visits) = 'array'),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_user_id, source_id),
 CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
);
ALTER TABLE public.commercial_places ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commercial_places FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.commercial_places TO authenticated;
GRANT ALL ON public.commercial_places TO service_role;
CREATE POLICY commercial_own_select ON public.commercial_places FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY commercial_own_insert ON public.commercial_places FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid());
CREATE POLICY commercial_own_update ON public.commercial_places FOR UPDATE TO authenticated USING(owner_user_id=auth.uid()) WITH CHECK(owner_user_id=auth.uid());
CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.commercial_places FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

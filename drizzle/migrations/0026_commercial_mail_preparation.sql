-- Preparada únicamente. NO aplicar durante las pruebas locales.
-- Reutiliza las identidades de clientes e iglesias existentes.
CREATE TABLE public.commercial_mail_contacts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL DEFAULT auth.uid(),
 client_id uuid REFERENCES public.clients(id),
 place_id uuid REFERENCES public.commercial_places(id),
 diocese text NOT NULL DEFAULT '',
 email text NOT NULL CHECK (email = lower(btrim(email))),
 consent text NOT NULL DEFAULT 'Sin registrar' CHECK (consent IN ('Sin registrar','Otorgado','Revocado')),
 consent_note text NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'Pendiente' CHECK (state IN ('Pendiente','Borrador','Respondió','Seguimiento','Baja')),
 purpose text NOT NULL DEFAULT 'individual' CHECK (purpose IN ('individual','campaign')),
 next_follow_up date,
 thread_id text NOT NULL DEFAULT '', reply text NOT NULL DEFAULT '',
 subject text NOT NULL DEFAULT '', body text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_user_id,email),
 CHECK (client_id IS NOT NULL OR place_id IS NOT NULL),
 CHECK (consent <> 'Otorgado' OR length(btrim(consent_note)) > 0),
 CHECK (consent <> 'Revocado' OR state = 'Baja')
);
ALTER TABLE public.commercial_mail_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commercial_mail_contacts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.commercial_mail_contacts TO authenticated;
CREATE POLICY mail_own_select ON public.commercial_mail_contacts FOR SELECT TO authenticated USING(owner_user_id=auth.uid());
CREATE POLICY mail_own_insert ON public.commercial_mail_contacts FOR INSERT TO authenticated WITH CHECK(owner_user_id=auth.uid() AND (client_id IS NULL OR EXISTS(SELECT 1 FROM public.clients c WHERE c.id=client_id AND c.owner_user_id=auth.uid())) AND (place_id IS NULL OR EXISTS(SELECT 1 FROM public.commercial_places p WHERE p.id=place_id AND p.owner_user_id=auth.uid())));
CREATE POLICY mail_own_update ON public.commercial_mail_contacts FOR UPDATE TO authenticated USING(owner_user_id=auth.uid()) WITH CHECK(owner_user_id=auth.uid() AND (client_id IS NULL OR EXISTS(SELECT 1 FROM public.clients c WHERE c.id=client_id AND c.owner_user_id=auth.uid())) AND (place_id IS NULL OR EXISTS(SELECT 1 FROM public.commercial_places p WHERE p.id=place_id AND p.owner_user_id=auth.uid())));
CREATE TRIGGER commercial_mail_updated_at BEFORE UPDATE ON public.commercial_mail_contacts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

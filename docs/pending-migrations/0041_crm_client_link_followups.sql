-- 0041 · CRM: vincular oportunidades con fichas de cliente por teléfono y
-- preparar (apagada) la estructura de seguimientos automáticos.
-- Idempotente. Solo agrega columnas, funciones, índices y tablas; no borra filas
-- ni modifica la recepción/envío de WhatsApp ni el asistente.

CREATE OR REPLACE FUNCTION public.crm_phone_digits(p text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog AS $$
  SELECT CASE
    WHEN d ~ '^09[0-9]{8}$' THEN '593' || substr(d, 2)
    WHEN d ~ '^[1-9][0-9]{7,14}$' THEN d
    ELSE ''
  END
  FROM (SELECT regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') AS d) s
$$;

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS phone_normalized text
  GENERATED ALWAYS AS (public.crm_phone_digits(CASE WHEN whatsapp <> '' THEN whatsapp ELSE phone END)) STORED;
CREATE INDEX IF NOT EXISTS clients_owner_phone_normalized
  ON public.clients(owner_user_id, phone_normalized) WHERE phone_normalized <> '';
CREATE INDEX IF NOT EXISTS crm_opportunities_owner_client
  ON public.crm_opportunities(owner_user_id, client_id);

-- Busca la ficha por teléfono o la crea. Serializa por propietaria+teléfono.
CREATE OR REPLACE FUNCTION public.crm_client_for_phone(p_owner uuid, p_phone text, p_name text, p_interest text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_digits text := public.crm_phone_digits(p_phone);
  v_id uuid;
  v_next int;
BEGIN
  IF p_owner IS NULL OR v_digits = '' THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-client:' || p_owner::text || ':' || v_digits, 0));
  SELECT id INTO v_id FROM public.clients
   WHERE owner_user_id = p_owner AND phone_normalized = v_digits
   ORDER BY created_at, id LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-client-code:' || p_owner::text, 0));
  SELECT coalesce(max(substring(code FROM '^CLI-([0-9]+)$')::int), 0) + 1 INTO v_next
    FROM public.clients WHERE owner_user_id = p_owner;
  INSERT INTO public.clients(owner_user_id, code, name, phone, whatsapp, type, interest, stage, notes)
  VALUES (p_owner, 'CLI-' || lpad(v_next::text, 4, '0'),
          left(coalesce(nullif(btrim(p_name), ''), 'Contacto de WhatsApp'), 200),
          v_digits, v_digits, 'Coleccionista privado',
          left(coalesce(p_interest, ''), 500), 'Nuevo contacto',
          'Ficha creada automáticamente desde una consulta del CRM.')
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.crm_client_for_phone(uuid, text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_link_opportunity_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.client_id IS NULL THEN
    NEW.client_id := public.crm_client_for_phone(NEW.owner_user_id, NEW.phone, NEW.contact_name, NEW.artwork);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_link_opportunity_client() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS crm_link_opportunity_client ON public.crm_opportunities;
CREATE TRIGGER crm_link_opportunity_client BEFORE INSERT ON public.crm_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.crm_link_opportunity_client();

-- Relleno único: solo completa vínculos vacíos; no cambia el resto de la oportunidad.
UPDATE public.crm_opportunities o
   SET client_id = public.crm_client_for_phone(o.owner_user_id, o.phone, o.contact_name, o.artwork)
 WHERE o.client_id IS NULL AND public.crm_phone_digits(o.phone) <> '';

-- Índice único solo si no quedan teléfonos duplicados (los duplicados se revisan a mano).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.clients WHERE phone_normalized <> ''
     GROUP BY owner_user_id, phone_normalized HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS clients_owner_phone_unique
      ON public.clients(owner_user_id, phone_normalized) WHERE phone_normalized <> '';
  END IF;
END $$;

-- Estructura de seguimientos automáticos: solo configuración, siempre apagada.
CREATE TABLE IF NOT EXISTS public.crm_follow_up_rules (
  owner_user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  enabled boolean NOT NULL DEFAULT false CHECK (enabled = false),
  idle_days integer NOT NULL DEFAULT 3 CHECK (idle_days BETWEEN 1 AND 60),
  max_attempts integer NOT NULL DEFAULT 2 CHECK (max_attempts BETWEEN 1 AND 5),
  template_name text NOT NULL DEFAULT '' CHECK (length(template_name) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.crm_follow_up_rules TO authenticated;
GRANT ALL ON public.crm_follow_up_rules TO service_role;
ALTER TABLE public.crm_follow_up_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_follow_up_rules_owner ON public.crm_follow_up_rules;
CREATE POLICY crm_follow_up_rules_owner ON public.crm_follow_up_rules FOR ALL TO authenticated
  USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.crm_follow_up_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL DEFAULT auth.uid(),
  opportunity_id uuid NOT NULL REFERENCES public.crm_opportunities(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.crm_whatsapp_conversations(id) ON DELETE SET NULL,
  attempt integer NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 5),
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'cancelled')),
  cancel_reason text NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (opportunity_id, attempt)
);
CREATE INDEX IF NOT EXISTS crm_follow_up_queue_owner_due ON public.crm_follow_up_queue(owner_user_id, status, due_at);
GRANT SELECT ON public.crm_follow_up_queue TO authenticated;
GRANT ALL ON public.crm_follow_up_queue TO service_role;
ALTER TABLE public.crm_follow_up_queue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_follow_up_queue_owner_read ON public.crm_follow_up_queue;
CREATE POLICY crm_follow_up_queue_owner_read ON public.crm_follow_up_queue FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid());

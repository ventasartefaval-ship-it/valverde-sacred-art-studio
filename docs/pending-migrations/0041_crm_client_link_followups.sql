-- REVIEW ONLY · 0041 · aplicar después de 0038–0040, con aprobación aparte; nunca reproducir el diario antiguo.
-- CRM: (a) vincula oportunidades con fichas de cliente por teléfono, sin duplicados;
--      (b) seguimiento automático de WhatsApp en modo SIMULACIÓN obligatoria.
-- Idempotente. No borra filas, no cambia la recepción/envío de WhatsApp ni el asistente.
-- El envío real está bloqueado por diseño: dry_run tiene CHECK (dry_run) y este SQL
-- nunca llama a Meta. Activar envío real exige una migración nueva y revisada.

-- ───────── (a) Fichas de cliente por teléfono ─────────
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

-- Relleno único: solo completa vínculos vacíos.
UPDATE public.crm_opportunities o
   SET client_id = public.crm_client_for_phone(o.owner_user_id, o.phone, o.contact_name, o.artwork)
 WHERE o.client_id IS NULL AND public.crm_phone_digits(o.phone) <> '';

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

-- ───────── (b) Seguimiento automático (solo simulación) ─────────
CREATE TABLE IF NOT EXISTS public.crm_follow_up_rules (
  owner_user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  enabled boolean NOT NULL DEFAULT true,                -- clasificación y programación activas (solo simulación)
  dry_run boolean NOT NULL DEFAULT true CHECK (dry_run), -- envío real bloqueado
  -- Política editable desde Sacrum Manager. Días contados desde el PRIMER mensaje del cliente.
  -- Máximo 2 seguimientos por oportunidad. A = «Solo consultó/no respondió», B = «Interesado».
  a1_day integer NOT NULL DEFAULT 3 CHECK (a1_day BETWEEN 1 AND 30),
  a2_enabled boolean NOT NULL DEFAULT true,
  a2_day integer NOT NULL DEFAULT 7 CHECK (a2_day BETWEEN 2 AND 60),
  b1_day integer NOT NULL DEFAULT 3 CHECK (b1_day BETWEEN 1 AND 30),
  b2_enabled boolean NOT NULL DEFAULT false,
  b2_day integer NOT NULL DEFAULT 7 CHECK (b2_day BETWEEN 2 AND 60),
  window_start_hour integer NOT NULL DEFAULT 9 CHECK (window_start_hour BETWEEN 0 AND 23),
  window_end_hour integer NOT NULL DEFAULT 19 CHECK (window_end_hour BETWEEN 1 AND 24),
  message_a text NOT NULL DEFAULT 'Hola, ¿cómo estás? Te saludamos de Valverde Sacrum. Queríamos saber si tuviste oportunidad de revisar nuestro medallón de la Sagrada Familia. ¿Tienes alguna pregunta o te gustaría conocer las formas de pago?' CHECK (length(message_a) <= 1000),
  message_a2 text NOT NULL DEFAULT 'Hola, te saludamos nuevamente de Valverde Sacrum. Queríamos saber si todavía estás interesado en el medallón de la Sagrada Familia. Con gusto podemos ayudarte a reservar el tuyo.' CHECK (length(message_a2) <= 1000),
  message_b text NOT NULL DEFAULT 'Hola, ¿cómo estás? Queríamos saber si ya decidiste qué acabado prefieres para tu medallón, blanco o beige. También podemos ayudarte a coordinar el pago y el envío.' CHECK (length(message_b) <= 1000),
  message_b2 text NOT NULL DEFAULT 'Hola, te saludamos nuevamente de Valverde Sacrum. Seguimos atentos para ayudarte con tu medallón de la Sagrada Familia. Si quieres, coordinamos contigo el acabado, el pago y el envío.' CHECK (length(message_b2) <= 1000),
  -- Imagen del medallón (bucket privado) que acompaña al 1.er seguimiento tipo A.
  image_path text NOT NULL DEFAULT '' CHECK (length(image_path) <= 300),
  -- Nombres de plantillas que Meta reporta APROBADAS (los asigna la app, no se escriben a mano).
  template_a text NOT NULL DEFAULT '' CHECK (template_a ~ '^[a-z0-9_]{0,200}$'),
  template_a2 text NOT NULL DEFAULT '' CHECK (template_a2 ~ '^[a-z0-9_]{0,200}$'),
  template_b text NOT NULL DEFAULT '' CHECK (template_b ~ '^[a-z0-9_]{0,200}$'),
  template_b2 text NOT NULL DEFAULT '' CHECK (template_b2 ~ '^[a-z0-9_]{0,200}$'),
  enroll_after timestamptz,  -- solo conversaciones con mensaje del cliente posterior entran solas
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (window_end_hour > window_start_hour),
  CHECK (a2_day > a1_day AND b2_day > b1_day)
);
GRANT SELECT, INSERT, UPDATE ON public.crm_follow_up_rules TO authenticated;
GRANT ALL ON public.crm_follow_up_rules TO service_role;
ALTER TABLE public.crm_follow_up_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_follow_up_rules_owner ON public.crm_follow_up_rules;
CREATE POLICY crm_follow_up_rules_owner ON public.crm_follow_up_rules FOR ALL TO authenticated
  USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.crm_follow_up_rules_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW.updated_at := now();
  -- Al activar por primera vez se fija el corte: lo anterior requiere selección explícita.
  IF NEW.enabled AND NEW.enroll_after IS NULL THEN NEW.enroll_after := now(); END IF;
  IF TG_OP = 'UPDATE' AND OLD.enroll_after IS NOT NULL THEN NEW.enroll_after := OLD.enroll_after; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_follow_up_rules_touch ON public.crm_follow_up_rules;
CREATE TRIGGER crm_follow_up_rules_touch BEFORE INSERT OR UPDATE ON public.crm_follow_up_rules
  FOR EACH ROW EXECUTE FUNCTION public.crm_follow_up_rules_touch();

-- Activación automática solo de lo seguro (clasificar y programar en simulación)
-- para la propietaria que ya tiene conversaciones. El corte enroll_after = momento de aplicar.
INSERT INTO public.crm_follow_up_rules(owner_user_id, enabled)
SELECT DISTINCT owner_user_id, true FROM public.crm_whatsapp_conversations
ON CONFLICT (owner_user_id) DO NOTHING;

-- Etiqueta comercial por conversación: automática + corrección manual.
CREATE TABLE IF NOT EXISTS public.crm_lead_labels (
  conversation_id uuid PRIMARY KEY REFERENCES public.crm_whatsapp_conversations(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL DEFAULT auth.uid(),
  auto_label text NOT NULL DEFAULT 'Solo consultó'
    CHECK (auto_label IN ('Solo consultó','Interesado','Listo para comprar','Cliente')),
  manual_label text CHECK (manual_label IN ('Solo consultó','Interesado','Listo para comprar','Cliente')),
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 300),
  priority_at timestamptz,
  follow_up_paused boolean NOT NULL DEFAULT false, -- pausa por contacto desde Sacrum Manager
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.crm_lead_labels ADD COLUMN IF NOT EXISTS follow_up_paused boolean NOT NULL DEFAULT false;
GRANT SELECT ON public.crm_lead_labels TO authenticated;
GRANT INSERT (conversation_id, owner_user_id, manual_label, follow_up_paused), UPDATE (manual_label, follow_up_paused) ON public.crm_lead_labels TO authenticated;
GRANT ALL ON public.crm_lead_labels TO service_role;
ALTER TABLE public.crm_lead_labels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_lead_labels_owner ON public.crm_lead_labels;
CREATE POLICY crm_lead_labels_owner ON public.crm_lead_labels FOR ALL TO authenticated
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.crm_whatsapp_conversations c
     WHERE c.id = conversation_id AND c.owner_user_id = auth.uid()));

/* Clasificación por reglas, sin IA. Una segunda pregunta NO es compra:
 * «Listo para comprar» exige mención explícita de pago/reserva/envío/factura
 * (sin negación) o un pase previo por intención de compra. */
CREATE OR REPLACE FUNCTION public.crm_lead_classify(p_conv uuid) RETURNS TABLE(label text, reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  c public.crm_whatsapp_conversations%ROWTYPE;
  v_stage text; v_buy text; v_count int;
BEGIN
  SELECT * INTO c FROM public.crm_whatsapp_conversations WHERE id = p_conv;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT stage INTO v_stage FROM public.crm_opportunities WHERE id = c.opportunity_id AND owner_user_id = c.owner_user_id;
  IF v_stage = 'Venta confirmada' THEN RETURN QUERY SELECT 'Cliente'::text, 'Venta confirmada en el CRM'::text; RETURN; END IF;
  SELECT m.body INTO v_buy FROM public.crm_whatsapp_messages m
   WHERE m.conversation_id = c.id AND m.owner_user_id = c.owner_user_id
     AND translate(lower(m.body), 'áéíóúü', 'aeiouu') ~ '\m(pago|pagos|pagar|pagaria|reserva|reservar|reservo|separar|separo|envio|envios|enviar|envian|factura|facturar|transferencia|transfiero|deposito|abono|abonar)\M'
     AND translate(lower(m.body), 'áéíóúü', 'aeiouu') !~ '\mno (quiero|deseo|voy a|necesito|me interesa)\M'
   ORDER BY m.occurred_at DESC LIMIT 1;
  IF v_buy IS NOT NULL OR c.handoff_reason LIKE 'Intención de compra%' THEN
    RETURN QUERY SELECT 'Listo para comprar'::text, 'Mencionó pago, reserva, envío o factura'::text; RETURN;
  END IF;
  SELECT count(*) INTO v_count FROM public.crm_whatsapp_messages m
   WHERE m.conversation_id = c.id AND m.owner_user_id = c.owner_user_id AND length(btrim(m.body)) >= 4
     AND translate(lower(btrim(m.body)), 'áéíóúü', 'aeiouu') !~ '^(hola|buen(os|as)? (dias|tardes|noches)|buen dia|saludos|gracias|muchas gracias|ok|okay|listo|de acuerdo)[!.?\s]*$';
  IF v_count >= 2 THEN RETURN QUERY SELECT 'Interesado'::text, 'Conversó e hizo preguntas adicionales'::text; RETURN; END IF;
  RETURN QUERY SELECT 'Solo consultó'::text, 'Preguntó precio o información y no siguió'::text;
END $$;
REVOKE ALL ON FUNCTION public.crm_lead_classify(uuid) FROM PUBLIC, anon, authenticated;

-- Conversaciones antiguas elegidas expresamente por la propietaria.
CREATE TABLE IF NOT EXISTS public.crm_follow_up_selections (
  conversation_id uuid PRIMARY KEY REFERENCES public.crm_whatsapp_conversations(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL DEFAULT auth.uid(),
  selected_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.crm_follow_up_selections TO authenticated;
GRANT ALL ON public.crm_follow_up_selections TO service_role;
ALTER TABLE public.crm_follow_up_selections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_follow_up_selections_owner ON public.crm_follow_up_selections;
CREATE POLICY crm_follow_up_selections_owner ON public.crm_follow_up_selections FOR ALL TO authenticated
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.crm_whatsapp_conversations c
     WHERE c.id = conversation_id AND c.owner_user_id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.crm_follow_up_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  opportunity_id uuid NOT NULL REFERENCES public.crm_opportunities(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.crm_whatsapp_conversations(id) ON DELETE CASCADE,
  base_at timestamptz NOT NULL, -- desde qué momento se calculó (primer mensaje, envío previo o respuesta)
  attempt integer NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 2),
  follow_up_type text NOT NULL DEFAULT 'A' CHECK (follow_up_type IN ('A','B')),
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned','processing','simulated','sent','cancelled','blocked','failed')),
  send_mode text NOT NULL DEFAULT '' CHECK (send_mode IN ('','template')), -- nunca texto libre
  template_name text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  image_path text NOT NULL DEFAULT '',
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 300),
  tries integer NOT NULL DEFAULT 0 CHECK (tries BETWEEN 0 AND 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (opportunity_id, attempt) -- máximo 2 por oportunidad, para siempre
);
CREATE INDEX IF NOT EXISTS crm_follow_up_queue_owner_due ON public.crm_follow_up_queue(owner_user_id, status, due_at);
GRANT SELECT ON public.crm_follow_up_queue TO authenticated;
GRANT ALL ON public.crm_follow_up_queue TO service_role;
ALTER TABLE public.crm_follow_up_queue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_follow_up_queue_owner_read ON public.crm_follow_up_queue;
CREATE POLICY crm_follow_up_queue_owner_read ON public.crm_follow_up_queue FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.crm_follow_up_events (
  id bigserial PRIMARY KEY,
  owner_user_id uuid NOT NULL,
  queue_id uuid NOT NULL REFERENCES public.crm_follow_up_queue(id) ON DELETE CASCADE,
  event text NOT NULL,
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_follow_up_events_queue ON public.crm_follow_up_events(queue_id, created_at);
GRANT SELECT ON public.crm_follow_up_events TO authenticated;
GRANT ALL ON public.crm_follow_up_events TO service_role;
ALTER TABLE public.crm_follow_up_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_follow_up_events_owner_read ON public.crm_follow_up_events;
CREATE POLICY crm_follow_up_events_owner_read ON public.crm_follow_up_events FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid());

-- Motivo para NO enviar, evaluado con datos frescos. NULL = puede continuar.
CREATE OR REPLACE FUNCTION public.crm_follow_up_stop_reason(p_queue uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN o.id IS NULL OR c.id IS NULL THEN 'Oportunidad o conversación no disponible'
    WHEN o.stage = 'Venta confirmada' THEN 'Venta confirmada'
    WHEN o.stage = 'No concretado' THEN 'Venta perdida'
    WHEN o.archived THEN 'Oportunidad archivada'
    WHEN c.mode = 'stopped' THEN 'Pidió no recibir mensajes'
    WHEN c.mode = 'human' OR c.needs_attention THEN 'Atención personal'
    WHEN coalesce(l.manual_label, l.auto_label) IN ('Listo para comprar', 'Cliente') THEN 'Listo para comprar: atención personal'
    ELSE NULL END
  FROM public.crm_follow_up_queue q
  LEFT JOIN public.crm_opportunities o ON o.id = q.opportunity_id AND o.owner_user_id = q.owner_user_id
  LEFT JOIN public.crm_whatsapp_conversations c ON c.id = q.conversation_id AND c.owner_user_id = q.owner_user_id
  LEFT JOIN public.crm_lead_labels l ON l.conversation_id = q.conversation_id
  WHERE q.id = p_queue
$$;
REVOKE ALL ON FUNCTION public.crm_follow_up_stop_reason(uuid) FROM PUBLIC, anon, authenticated;

-- Hora local de Guayaquil dentro de la ventana; si no, siguiente apertura.
CREATE OR REPLACE FUNCTION public.crm_follow_up_window(p_at timestamptz, p_start int, p_end int) RETURNS timestamptz
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
  v_local timestamp := p_at AT TIME ZONE 'America/Guayaquil';
  v_hour int := extract(hour FROM v_local);
BEGIN
  IF v_hour >= p_start AND v_hour < p_end THEN RETURN p_at; END IF;
  IF v_hour >= p_end THEN v_local := date_trunc('day', v_local) + interval '1 day';
  ELSE v_local := date_trunc('day', v_local); END IF;
  RETURN (v_local + make_interval(hours => p_start)) AT TIME ZONE 'America/Guayaquil';
END $$;

-- Texto / plantilla según tipo (A/B) y número de seguimiento (1/2).
CREATE OR REPLACE FUNCTION public.crm_follow_up_pick(r public.crm_follow_up_rules, p_type text, p_attempt int, p_template boolean)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN p_template THEN
    CASE p_type || p_attempt WHEN 'A1' THEN r.template_a WHEN 'A2' THEN r.template_a2 WHEN 'B1' THEN r.template_b ELSE r.template_b2 END
  ELSE
    CASE p_type || p_attempt WHEN 'A1' THEN r.message_a WHEN 'A2' THEN r.message_a2 WHEN 'B1' THEN r.message_b ELSE r.message_b2 END
  END
$$;
-- ¿Se permite un 2.º seguimiento para este tipo?
CREATE OR REPLACE FUNCTION public.crm_follow_up_second_allowed(r public.crm_follow_up_rules, p_type text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE p_type WHEN 'A' THEN r.a2_enabled WHEN 'B' THEN r.b2_enabled ELSE false END
$$;

/*
 * Un ciclo del programador para una propietaria. Idempotente y serializado por
 * propietaria. Planifica, cancela y procesa. Como dry_run es obligatorio, procesar
 * significa registrar la SIMULACIÓN; nunca hay llamada a Meta desde aquí.
 */
CREATE OR REPLACE FUNCTION public.crm_follow_up_tick(p_owner uuid, p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r public.crm_follow_up_rules%ROWTYPE;
  c record;
  q record;
  v_reason text; v_when timestamptz; v_id uuid;
  v_label text; v_why text; v_effective text; v_type text; v_prio int := 0;
  v_planned int := 0; v_cancelled int := 0; v_simulated int := 0; v_blocked int := 0; v_deferred int := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-follow-up:' || p_owner::text, 0));
  -- 0. Clasificar (siempre; es solo lectura de la conversación + etiqueta propia).
  FOR c IN SELECT cv.id, cv.opportunity_id FROM public.crm_whatsapp_conversations cv WHERE cv.owner_user_id = p_owner LOOP
    SELECT k.label, k.reason INTO v_label, v_why FROM public.crm_lead_classify(c.id) k;
    CONTINUE WHEN v_label IS NULL;
    INSERT INTO public.crm_lead_labels(conversation_id, owner_user_id, auto_label, reason, updated_at)
    VALUES (c.id, p_owner, v_label, v_why, p_now)
    ON CONFLICT (conversation_id) DO UPDATE SET auto_label = EXCLUDED.auto_label, reason = EXCLUDED.reason,
      updated_at = EXCLUDED.updated_at
      WHERE crm_lead_labels.auto_label IS DISTINCT FROM EXCLUDED.auto_label OR crm_lead_labels.reason IS DISTINCT FROM EXCLUDED.reason;
    SELECT coalesce(manual_label, auto_label) INTO v_effective FROM public.crm_lead_labels WHERE conversation_id = c.id;
    -- «Listo para comprar»: tarea de atención prioritaria una sola vez.
    IF v_effective = 'Listo para comprar' AND (SELECT priority_at FROM public.crm_lead_labels WHERE conversation_id = c.id) IS NULL THEN
      UPDATE public.crm_lead_labels SET priority_at = p_now WHERE conversation_id = c.id;
      UPDATE public.crm_opportunities SET priority = 'Alta',
        next_action = 'Atención prioritaria: listo para comprar. Confirma forma de pago y envío; pide datos de factura solo si los necesita.',
        next_follow_up = (p_now AT TIME ZONE 'America/Guayaquil')::date
       WHERE id = c.opportunity_id AND owner_user_id = p_owner AND NOT archived
         AND stage NOT IN ('Venta confirmada', 'No concretado');
      v_prio := v_prio + 1;
    END IF;
    -- «Cliente»: seguimiento de ENTREGA (tarea interna), nunca mensaje de venta.
    IF v_effective = 'Cliente' AND (SELECT priority_at FROM public.crm_lead_labels WHERE conversation_id = c.id) IS NULL THEN
      UPDATE public.crm_lead_labels SET priority_at = p_now WHERE conversation_id = c.id;
      UPDATE public.crm_opportunities SET
        next_action = 'Seguimiento de entrega: confirma estado de la pieza, fecha y envío con el cliente.'
       WHERE id = c.opportunity_id AND owner_user_id = p_owner AND NOT archived;
    END IF;
  END LOOP;

  SELECT * INTO r FROM public.crm_follow_up_rules WHERE owner_user_id = p_owner;
  IF NOT FOUND OR NOT r.enabled THEN RETURN jsonb_build_object('status', 'paused', 'priority', v_prio); END IF;

  -- 1. Cancelar lo planificado que ya no corresponde.
  FOR q IN SELECT id FROM public.crm_follow_up_queue
            WHERE owner_user_id = p_owner AND status IN ('planned', 'blocked') FOR UPDATE LOOP
    v_reason := public.crm_follow_up_stop_reason(q.id);
    IF v_reason IS NOT NULL THEN
      UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = v_reason, updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Cancelado', v_reason);
      v_cancelled := v_cancelled + 1;
    END IF;
  END LOOP;

  -- 1b. Si el cliente respondió después de calcular el 2.º seguimiento, se recalcula
  --     según la nueva conversación (o se cancela si ya no corresponde). Sin bombardear.
  FOR q IN SELECT f.id, f.base_at, cv.latest_at, coalesce(l.manual_label, l.auto_label) AS label
             FROM public.crm_follow_up_queue f
             JOIN public.crm_whatsapp_conversations cv ON cv.id = f.conversation_id
             LEFT JOIN public.crm_lead_labels l ON l.conversation_id = f.conversation_id
            WHERE f.owner_user_id = p_owner AND f.attempt = 2 AND f.status IN ('planned', 'blocked')
              AND cv.latest_at > f.base_at FOR UPDATE OF f LOOP
    v_type := CASE q.label WHEN 'Solo consultó' THEN 'A' WHEN 'Interesado' THEN 'B' END;
    IF v_type IS NULL OR NOT public.crm_follow_up_second_allowed(r, v_type) THEN
      UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = 'Cliente respondió', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Cancelado', 'Cliente respondió');
      v_cancelled := v_cancelled + 1;
    ELSE
      UPDATE public.crm_follow_up_queue SET status = 'planned', follow_up_type = v_type, base_at = q.latest_at, tries = 0,
        due_at = q.latest_at + make_interval(days => CASE v_type WHEN 'A' THEN r.a1_day ELSE r.b1_day END),
        reason = '', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
      VALUES (p_owner, q.id, 'Recalculado', 'El cliente respondió; nuevo plazo desde su último mensaje, tipo ' || v_type);
    END IF;
  END LOOP;

  -- 2. Planificar el siguiente paso (máximo 2 por oportunidad).
  FOR c IN
    SELECT cv.id, cv.opportunity_id, cv.latest_at, f.first_at,
           CASE coalesce(l.manual_label, l.auto_label) WHEN 'Solo consultó' THEN 'A' WHEN 'Interesado' THEN 'B' END AS kind,
           (SELECT max(x.updated_at) FROM public.crm_follow_up_queue x
             WHERE x.opportunity_id = cv.opportunity_id AND x.attempt = 1 AND x.status IN ('simulated', 'sent')) AS first_sent_at,
           EXISTS (SELECT 1 FROM public.crm_follow_up_queue x WHERE x.opportunity_id = cv.opportunity_id AND x.attempt = 1) AS has1,
           EXISTS (SELECT 1 FROM public.crm_follow_up_queue x WHERE x.opportunity_id = cv.opportunity_id AND x.attempt = 2) AS has2
      FROM public.crm_whatsapp_conversations cv
      JOIN LATERAL (SELECT min(m.occurred_at) AS first_at FROM public.crm_whatsapp_messages m
                     WHERE m.conversation_id = cv.id AND m.owner_user_id = p_owner) f ON f.first_at IS NOT NULL
      JOIN public.crm_opportunities o ON o.id = cv.opportunity_id AND o.owner_user_id = p_owner
      JOIN public.crm_lead_labels l ON l.conversation_id = cv.id
       AND coalesce(l.manual_label, l.auto_label) IN ('Solo consultó', 'Interesado') AND NOT l.follow_up_paused
     WHERE cv.owner_user_id = p_owner AND cv.mode = 'automatic' AND NOT cv.needs_attention
       AND o.stage NOT IN ('Venta confirmada', 'No concretado') AND NOT o.archived
       AND (f.first_at >= r.enroll_after
            OR EXISTS (SELECT 1 FROM public.crm_follow_up_selections s WHERE s.conversation_id = cv.id AND s.owner_user_id = p_owner))
  LOOP
    v_id := NULL;
    IF NOT c.has1 THEN
      INSERT INTO public.crm_follow_up_queue(owner_user_id, opportunity_id, conversation_id, base_at, attempt, follow_up_type, due_at)
      VALUES (p_owner, c.opportunity_id, c.id, c.first_at, 1, c.kind,
              c.first_at + make_interval(days => CASE c.kind WHEN 'A' THEN r.a1_day ELSE r.b1_day END))
      ON CONFLICT (opportunity_id, attempt) DO NOTHING RETURNING id INTO v_id;
      IF v_id IS NOT NULL THEN
        INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
        VALUES (p_owner, v_id, 'Programado', '1.er seguimiento tipo ' || c.kind || ' · día ' || CASE c.kind WHEN 'A' THEN r.a1_day ELSE r.b1_day END || ' desde el primer mensaje');
        v_planned := v_planned + 1;
      END IF;
    ELSIF c.first_sent_at IS NOT NULL AND NOT c.has2 AND public.crm_follow_up_second_allowed(r, c.kind) THEN
      IF c.latest_at > c.first_sent_at THEN
        -- Respondió al 1.º: un único paso más, calculado desde su último mensaje.
        v_when := c.latest_at + make_interval(days => CASE c.kind WHEN 'A' THEN r.a1_day ELSE r.b1_day END);
        v_why := 'tras su respuesta';
      ELSE
        v_when := greatest(c.first_at + make_interval(days => CASE c.kind WHEN 'A' THEN r.a2_day ELSE r.b2_day END),
                           c.first_sent_at + interval '24 hours');
        v_why := 'día ' || CASE c.kind WHEN 'A' THEN r.a2_day ELSE r.b2_day END || ' desde el primer mensaje, sin respuesta';
      END IF;
      INSERT INTO public.crm_follow_up_queue(owner_user_id, opportunity_id, conversation_id, base_at, attempt, follow_up_type, due_at)
      VALUES (p_owner, c.opportunity_id, c.id, greatest(c.latest_at, c.first_sent_at), 2, c.kind, v_when)
      ON CONFLICT (opportunity_id, attempt) DO NOTHING RETURNING id INTO v_id;
      IF v_id IS NOT NULL THEN
        INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
        VALUES (p_owner, v_id, 'Programado', '2.º seguimiento tipo ' || c.kind || ' · ' || v_why);
        v_planned := v_planned + 1;
      END IF;
    END IF;
  END LOOP;

  -- 3. Procesar lo vencido con reconfirmación atómica (bloqueo de fila + recomprobación).
  FOR q IN SELECT * FROM public.crm_follow_up_queue
            WHERE owner_user_id = p_owner AND due_at <= p_now
              AND (status = 'planned'
                   -- reintento cuando la plantilla ya existe; nunca después del día 7
                   OR (status = 'blocked' AND reason IN ('Falta plantilla aprobada de Meta', 'Falta la imagen del medallón') AND base_at + interval '7 days' > p_now
                       AND public.crm_follow_up_pick(r, follow_up_type, attempt, true) <> ''
                       AND (follow_up_type || attempt <> 'A1' OR r.image_path <> '')))
            ORDER BY due_at FOR UPDATE SKIP LOCKED LOOP
    v_when := public.crm_follow_up_window(p_now, r.window_start_hour, r.window_end_hour);
    IF v_when > p_now THEN
      UPDATE public.crm_follow_up_queue SET due_at = v_when, updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
      VALUES (p_owner, q.id, 'Aplazado', 'Fuera del horario de atención (Guayaquil)');
      v_deferred := v_deferred + 1; CONTINUE;
    END IF;
    v_reason := public.crm_follow_up_stop_reason(q.id);
    IF v_reason IS NOT NULL THEN
      UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = v_reason, updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Cancelado', v_reason);
      v_cancelled := v_cancelled + 1; CONTINUE;
    END IF;
    -- Pausa por contacto: se aplaza un día; pasado el día 7, se cancela.
    IF coalesce((SELECT follow_up_paused FROM public.crm_lead_labels WHERE conversation_id = q.conversation_id), false) THEN
      IF p_now + interval '1 day' > q.base_at + interval '7 days' THEN
        UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = 'Pausado para este contacto', updated_at = p_now WHERE id = q.id;
        INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Cancelado', 'Pausado para este contacto');
        v_cancelled := v_cancelled + 1; CONTINUE;
      END IF;
      UPDATE public.crm_follow_up_queue SET due_at = p_now + interval '1 day', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Aplazado', 'Pausado para este contacto');
      v_deferred := v_deferred + 1; CONTINUE;
    END IF;
    -- Conversación activa: si el cliente escribió hace menos de 24 h, el seguimiento
    -- sobra ahora. Se aplaza hasta 24 h de silencio; pasado el día 7, se cancela.
    SELECT latest_at INTO v_when FROM public.crm_whatsapp_conversations WHERE id = q.conversation_id;
    IF p_now - v_when < interval '24 hours' THEN
      IF v_when + interval '24 hours' > q.base_at + interval '7 days' THEN
        UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = 'Conversación activa', updated_at = p_now WHERE id = q.id;
        INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Cancelado', 'Conversación activa');
        v_cancelled := v_cancelled + 1; CONTINUE;
      END IF;
      UPDATE public.crm_follow_up_queue SET due_at = v_when + interval '24 hours', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
      VALUES (p_owner, q.id, 'Aplazado', 'Conversación activa: espera 24 h sin mensajes del cliente');
      v_deferred := v_deferred + 1; CONTINUE;
    END IF;
    UPDATE public.crm_follow_up_queue SET status = 'processing', tries = tries + 1, updated_at = p_now WHERE id = q.id;
    -- El tipo se adapta a la conversación actual (p. ej. pasó de «Solo consultó» a «Interesado»).
    SELECT CASE coalesce(l.manual_label, l.auto_label) WHEN 'Solo consultó' THEN 'A' WHEN 'Interesado' THEN 'B' END
      INTO v_type FROM public.crm_lead_labels l WHERE l.conversation_id = q.conversation_id;
    v_type := coalesce(v_type, q.follow_up_type);
    IF q.attempt = 2 AND NOT public.crm_follow_up_second_allowed(r, v_type) THEN
      UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = '2.º seguimiento desactivado para este tipo', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Cancelado', '2.º seguimiento desactivado');
      v_cancelled := v_cancelled + 1; CONTINUE;
    END IF;
    -- Fuera de 24 h: SOLO plantilla aprobada por Meta, nunca texto libre.
    IF public.crm_follow_up_pick(r, v_type, q.attempt, true) = '' THEN
      UPDATE public.crm_follow_up_queue SET status = 'blocked', send_mode = 'template', follow_up_type = v_type,
        reason = 'Falta plantilla aprobada de Meta', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
      VALUES (p_owner, q.id, 'Bloqueado', 'Sin plantilla aprobada; no se usa texto libre');
      v_blocked := v_blocked + 1; CONTINUE;
    END IF;
    IF v_type = 'A' AND q.attempt = 1 AND r.image_path = '' THEN
      UPDATE public.crm_follow_up_queue SET status = 'blocked', send_mode = 'template', follow_up_type = v_type,
        reason = 'Falta la imagen del medallón', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
      VALUES (p_owner, q.id, 'Bloqueado', 'El 1.er seguimiento a quien no respondió lleva la imagen del medallón');
      v_blocked := v_blocked + 1; CONTINUE;
    END IF;
    UPDATE public.crm_follow_up_queue SET send_mode = 'template', follow_up_type = v_type,
      template_name = public.crm_follow_up_pick(r, v_type, q.attempt, true),
      body = public.crm_follow_up_pick(r, v_type, q.attempt, false),
      image_path = CASE WHEN v_type = 'A' AND q.attempt = 1 THEN r.image_path ELSE '' END WHERE id = q.id;
    -- dry_run es obligatorio: se registra la simulación y no se envía nada.
    UPDATE public.crm_follow_up_queue SET status = 'simulated', reason = 'Simulación: no se envió', updated_at = p_now WHERE id = q.id;
    INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
    VALUES (p_owner, q.id, 'Simulado', 'Se habría enviado; ningún mensaje salió');
    v_simulated := v_simulated + 1;
  END LOOP;

  RETURN jsonb_build_object('status', 'ok', 'planned', v_planned, 'cancelled', v_cancelled,
    'simulated', v_simulated, 'blocked', v_blocked, 'deferred', v_deferred, 'priority', v_prio);
END $$;
REVOKE ALL ON FUNCTION public.crm_follow_up_tick(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_follow_up_tick(uuid, timestamptz) TO service_role;

-- Ejecución manual por la propietaria con su sesión.
CREATE OR REPLACE FUNCTION public.crm_follow_up_run_now() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicia sesión en Valverde.'; END IF;
  RETURN public.crm_follow_up_tick(auth.uid(), now());
END $$;
REVOKE ALL ON FUNCTION public.crm_follow_up_run_now() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_follow_up_run_now() TO authenticated;

-- Cancelar a mano un seguimiento planificado o bloqueado.
CREATE OR REPLACE FUNCTION public.crm_follow_up_cancel(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = 'Cancelado por la propietaria', updated_at = now()
   WHERE id = p_id AND owner_user_id = auth.uid() AND status IN ('planned', 'blocked', 'failed');
  IF FOUND THEN
    INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
    VALUES (auth.uid(), p_id, 'Cancelado', 'Cancelado por la propietaria');
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.crm_follow_up_cancel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_follow_up_cancel(uuid) TO authenticated;

-- ───────── (c) Imagen del medallón para el 1.er seguimiento (bucket privado crm-follow-up-media) ─────────
-- Cada propietaria solo accede a su carpeta: <owner_user_id>/...
DROP POLICY IF EXISTS crm_follow_up_media_owner_read ON storage.objects;
CREATE POLICY crm_follow_up_media_owner_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'crm-follow-up-media' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS crm_follow_up_media_owner_insert ON storage.objects;
CREATE POLICY crm_follow_up_media_owner_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'crm-follow-up-media' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS crm_follow_up_media_owner_delete ON storage.objects;
CREATE POLICY crm_follow_up_media_owner_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'crm-follow-up-media' AND (storage.foldername(name))[1] = auth.uid()::text);

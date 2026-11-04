-- REVIEW ONLY · 0042 · NO APLICAR sin aprobación expresa.
-- CRM > Seguimientos: emisor real de plantillas aprobadas por Meta.
--
-- Qué hace este SQL:
--   1. Añade a la cola los campos que devolvió Meta (identificador y hora real).
--   2. Permite los estados 'sending' (plantilla aprobada, esperando emisor) y
--      'uncertain' (el servidor no pudo confirmar el resultado).
--   3. Reescribe crm_follow_up_tick: con dry_run = true hace EXACTAMENTE lo de hoy
--      (marca 'simulated' y no llama a Meta). Solo si dry_run = false deja la fila
--      en 'sending' para que la envíe el emisor del servidor.
--   4. Crea las tres funciones que usa el emisor: listar, reclamar y cerrar.
--
-- Qué NO hace:
--   · No quita el bloqueo dry_run: la tabla conserva CHECK (dry_run), así que
--     mientras no se apruebe una migración nueva, el envío real sigue imposible.
--   · No toca la recepción de WhatsApp, el asistente, los precios ni el catálogo.
--   · No envía nada: este archivo no se ejecuta aquí.
-- Idempotente. No borra filas ni cambia fechas de los seguimientos ya programados.

ALTER TABLE public.crm_follow_up_queue
  ADD COLUMN IF NOT EXISTS provider_message_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sent_at timestamptz;

ALTER TABLE public.crm_follow_up_queue DROP CONSTRAINT IF EXISTS crm_follow_up_queue_status_check;
ALTER TABLE public.crm_follow_up_queue ADD CONSTRAINT crm_follow_up_queue_status_check
  CHECK (status IN ('planned', 'processing', 'sending', 'simulated', 'sent', 'uncertain', 'cancelled', 'blocked', 'failed'));

CREATE OR REPLACE FUNCTION public.crm_follow_up_tick(p_owner uuid, p_now timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  r public.crm_follow_up_rules%ROWTYPE;
  c record;
  q record;
  v_reason text; v_when timestamptz; v_id uuid;
  v_label text; v_why text; v_effective text; v_type text; v_prio int := 0;
  v_planned int := 0; v_cancelled int := 0; v_simulated int := 0; v_blocked int := 0; v_deferred int := 0;
  v_sending int := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-follow-up:' || p_owner::text, 0));
  FOR c IN SELECT cv.id, cv.opportunity_id FROM public.crm_whatsapp_conversations cv WHERE cv.owner_user_id = p_owner LOOP
    SELECT k.label, k.reason INTO v_label, v_why FROM public.crm_lead_classify(c.id) k;
    CONTINUE WHEN v_label IS NULL;
    INSERT INTO public.crm_lead_labels(conversation_id, owner_user_id, auto_label, reason, updated_at)
    VALUES (c.id, p_owner, v_label, v_why, p_now)
    ON CONFLICT (conversation_id) DO UPDATE SET auto_label = EXCLUDED.auto_label, reason = EXCLUDED.reason,
      updated_at = EXCLUDED.updated_at
      WHERE crm_lead_labels.auto_label IS DISTINCT FROM EXCLUDED.auto_label OR crm_lead_labels.reason IS DISTINCT FROM EXCLUDED.reason;
    SELECT coalesce(manual_label, auto_label) INTO v_effective FROM public.crm_lead_labels WHERE conversation_id = c.id;
    IF v_effective = 'Listo para comprar' AND (SELECT priority_at FROM public.crm_lead_labels WHERE conversation_id = c.id) IS NULL THEN
      UPDATE public.crm_lead_labels SET priority_at = p_now WHERE conversation_id = c.id;
      UPDATE public.crm_opportunities SET priority = 'Alta',
        next_action = 'Atención prioritaria: listo para comprar. Confirma forma de pago y envío; pide datos de factura solo si los necesita.',
        next_follow_up = (p_now AT TIME ZONE 'America/Guayaquil')::date
       WHERE id = c.opportunity_id AND owner_user_id = p_owner AND NOT archived
         AND stage NOT IN ('Venta confirmada', 'No concretado');
      v_prio := v_prio + 1;
    END IF;
    IF v_effective = 'Cliente' AND (SELECT priority_at FROM public.crm_lead_labels WHERE conversation_id = c.id) IS NULL THEN
      UPDATE public.crm_lead_labels SET priority_at = p_now WHERE conversation_id = c.id;
      UPDATE public.crm_opportunities SET
        next_action = 'Seguimiento de entrega: confirma estado de la pieza, fecha y envío con el cliente.'
       WHERE id = c.opportunity_id AND owner_user_id = p_owner AND NOT archived;
    END IF;
  END LOOP;

  SELECT * INTO r FROM public.crm_follow_up_rules WHERE owner_user_id = p_owner;
  IF NOT FOUND OR NOT r.enabled THEN RETURN jsonb_build_object('status', 'paused', 'priority', v_prio); END IF;

  FOR q IN SELECT id FROM public.crm_follow_up_queue
            WHERE owner_user_id = p_owner AND status IN ('planned', 'blocked') FOR UPDATE LOOP
    v_reason := public.crm_follow_up_stop_reason(q.id);
    IF v_reason IS NOT NULL THEN
      UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = v_reason, updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Cancelado', v_reason);
      v_cancelled := v_cancelled + 1;
    END IF;
  END LOOP;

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

  WITH stale AS (
    UPDATE public.crm_follow_up_queue SET status = 'failed', reason = 'Resultado sin confirmar; no se reenvía', updated_at = p_now
     WHERE owner_user_id = p_owner AND status = 'processing' AND updated_at < p_now - interval '10 minutes'
    RETURNING id
  )
  INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
  SELECT p_owner, id, 'Error', 'Resultado sin confirmar; no se reenvía' FROM stale;

  FOR q IN SELECT * FROM public.crm_follow_up_queue
            WHERE owner_user_id = p_owner AND due_at <= p_now
              AND (status = 'planned'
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
    SELECT CASE coalesce(l.manual_label, l.auto_label) WHEN 'Solo consultó' THEN 'A' WHEN 'Interesado' THEN 'B' END
      INTO v_type FROM public.crm_lead_labels l WHERE l.conversation_id = q.conversation_id;
    v_type := coalesce(v_type, q.follow_up_type);
    IF q.attempt = 2 AND NOT public.crm_follow_up_second_allowed(r, v_type) THEN
      UPDATE public.crm_follow_up_queue SET status = 'cancelled', reason = '2.º seguimiento desactivado para este tipo', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail) VALUES (p_owner, q.id, 'Cancelado', '2.º seguimiento desactivado');
      v_cancelled := v_cancelled + 1; CONTINUE;
    END IF;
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
    IF r.dry_run THEN
      UPDATE public.crm_follow_up_queue SET status = 'simulated', reason = 'Simulación: no se envió', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
      VALUES (p_owner, q.id, 'Simulado', 'Se habría enviado; ningún mensaje salió');
      v_simulated := v_simulated + 1;
    ELSE
      UPDATE public.crm_follow_up_queue SET status = 'sending', reason = '', updated_at = p_now WHERE id = q.id;
      INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
      VALUES (p_owner, q.id, 'En cola de envío', 'Plantilla aprobada; queda en manos del emisor del servidor');
      v_sending := v_sending + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status', 'ok', 'planned', v_planned, 'cancelled', v_cancelled,
    'simulated', v_simulated, 'sending', v_sending, 'blocked', v_blocked, 'deferred', v_deferred, 'priority', v_prio);
END $function$;


-- ───────── El emisor: tres funciones mínimas ─────────

-- Qué seguimientos están listos para enviar (solo de la propietaria que inicia sesión).
CREATE OR REPLACE FUNCTION public.crm_follow_up_pending_send()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT id FROM public.crm_follow_up_queue
   WHERE owner_user_id = auth.uid() AND status = 'sending' AND tries < 3
   ORDER BY due_at, id LIMIT 5
$$;

-- Reclamo atómico: una sola persona puede llevárselo; si se pierde, no se reenvía.
CREATE OR REPLACE FUNCTION public.crm_follow_up_claim_send(p_id uuid)
RETURNS TABLE(id uuid, template_name text, recipient text, image_path text, attempt int, follow_up_type text)
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH c AS (
    UPDATE public.crm_follow_up_queue q
       SET status = 'processing', tries = q.tries + 1, updated_at = now()
     WHERE q.id = p_id AND q.owner_user_id = auth.uid() AND q.status = 'sending' AND q.tries < 3
    RETURNING q.id, q.template_name, q.image_path, q.attempt, q.follow_up_type, q.opportunity_id
  )
  SELECT c.id, c.template_name, coalesce(o.phone, ''), c.image_path, c.attempt, c.follow_up_type
    FROM c JOIN public.crm_opportunities o ON o.id = c.opportunity_id
$$;

-- Cierre: Meta confirmó (sent), rechazó (failed) o no se pudo confirmar (uncertain).
-- 'uncertain' nunca vuelve a la cola: lo decide una persona.
CREATE OR REPLACE FUNCTION public.crm_follow_up_finish_send(p_id uuid, p_status text, p_provider_id text, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_status text := CASE WHEN p_status IN ('sent', 'failed', 'uncertain') THEN p_status ELSE 'failed' END;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Inicia sesión en Valverde.'; END IF;
  UPDATE public.crm_follow_up_queue
     SET status = v_status,
         provider_message_id = left(coalesce(p_provider_id, ''), 256),
         sent_at = CASE WHEN v_status = 'sent' THEN now() ELSE sent_at END,
         reason = left(coalesce(p_reason, ''), 300),
         updated_at = now()
   WHERE id = p_id AND owner_user_id = auth.uid() AND status = 'processing';
  IF FOUND THEN
    INSERT INTO public.crm_follow_up_events(owner_user_id, queue_id, event, detail)
    VALUES (auth.uid(), p_id,
            CASE v_status WHEN 'sent' THEN 'Enviado' WHEN 'uncertain' THEN 'Sin confirmar' ELSE 'Error' END,
            left(coalesce(p_reason, ''), 300));
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.crm_follow_up_pending_send() FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.crm_follow_up_claim_send(uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.crm_follow_up_finish_send(uuid, text, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.crm_follow_up_pending_send() TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_follow_up_claim_send(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_follow_up_finish_send(uuid, text, text, text) TO authenticated;

-- El bloqueo de simulación sigue intacto a propósito:
--   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--    WHERE conrelid = 'public.crm_follow_up_rules'::regclass AND conname LIKE '%dry_run%';
-- Quitarlo exige una migración nueva (0043) revisada y autorizada aparte.

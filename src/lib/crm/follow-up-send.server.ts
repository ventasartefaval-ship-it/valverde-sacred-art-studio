/**
 * Emisor real de los seguimientos automáticos.
 *
 * Solo envía plantillas ya aprobadas por Meta, y solo cuando la base de datos se
 * lo pide: la cola deja la fila en 'sending' (migración 0042) y aquí se reclama,
 * se manda una vez y se cierra. Con dry_run = true la base nunca deja filas en
 * 'sending', así que este módulo no tiene nada que enviar.
 *
 * Reglas de seguridad:
 *  · Un resultado no confirmado ('uncertain') no se reenvía nunca: lo ve una persona.
 *  · No se repite un POST cuyo resultado se desconoce.
 *  · No se guardan ni se devuelven cuerpos de Meta, números ni claves.
 */
type Env = Record<string, string | undefined>;

export type FollowUpSendClaim = {
  id: string;
  template_name: string;
  recipient: string;
  image_path: string;
  attempt: number;
  follow_up_type: string;
};

export type FollowUpSendStore = {
  /** Identificadores que la base dejó listos para enviar. */
  pending(): Promise<string[]>;
  /** Reclamo atómico: null si otro lo tomó o si ya no procede. */
  claim(id: string): Promise<FollowUpSendClaim | null>;
  finish(
    id: string,
    status: "sent" | "failed" | "uncertain",
    providerId: string | null,
    reason: string,
  ): Promise<void>;
};

export type FollowUpSendDeps = {
  env: Env;
  store: FollowUpSendStore;
  http?: typeof fetch;
  now?: () => number;
};

/** Nombre de plantilla Meta derivado del texto guardado: valverde_seguimiento_a1_ab12cd34 */
const TEMPLATE_NAME = /^valverde_seguimiento_[ab][12]_[0-9a-f]{8}$/;

function config(env: Env) {
  const token = env["WHATSAPP_ACCESS_TOKEN"]?.trim() ?? "",
    version = env["WHATSAPP_GRAPH_VERSION"] ?? "",
    phone = env["WHATSAPP_PHONE_NUMBER_ID"] ?? "";
  if (
    env["WHATSAPP_SEND_ENABLED"] !== "true" ||
    !token ||
    !/^v\d+\.0$/.test(version) ||
    !/^\d+$/.test(phone)
  )
    return null;
  return { token, url: `https://graph.facebook.com/${version}/${phone}/messages` };
}

/** Un solo intento de transporte. Lo que no se confirma, se informa; no se repite. */
export async function dispatchFollowUpSend(deps: FollowUpSendDeps, id: string): Promise<void> {
  const cfg = config(deps.env);
  if (!cfg) return;

  let claim: FollowUpSendClaim | null;
  try {
    claim = await deps.store.claim(id);
  } catch {
    return;
  }
  if (!claim) return;

  if (
    claim.id !== id ||
    !TEMPLATE_NAME.test(claim.template_name) ||
    !/^\d{8,15}$/.test(claim.recipient) ||
    claim.attempt < 1 ||
    claim.attempt > 2
  ) {
    try {
      await deps.store.finish(id, "failed", null, "El seguimiento no cumple las condiciones de envío.");
    } catch {
      /* La fila queda reclutada y sin reenvío automático. */
    }
    return;
  }

  let result: "sent" | "failed" | "uncertain" = "uncertain",
    providerId: string | null = null,
    reason = "";
  try {
    const response = await (deps.http ?? fetch)(cfg.url, {
      method: "POST",
      headers: { Authorization: "Bearer " + cfg.token, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: claim.recipient,
        type: "template",
        template: { name: claim.template_name, language: { code: "es" } },
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const payload = await response.json().catch(() => null);
      const value = (payload as { messages?: { id?: unknown }[] } | null)?.messages?.[0]?.id;
      if (typeof value === "string" && value.length > 0 && value.length <= 256) {
        result = "sent";
        providerId = value;
      }
    } else if (response.status >= 400 && response.status < 500) {
      result = "failed";
      const payload = await response.json().catch(() => null);
      const code = (payload as { error?: { code?: unknown } } | null)?.error?.code;
      // Solo el código numérico: ni el cuerpo de Meta, ni el número, ni la clave.
      reason = Number.isSafeInteger(code) ? `Meta rechazó el envío (código ${code}).` : "Meta rechazó el envío.";
    }
  } catch {
    /* Timeout o respuesta ilegible: no se sabe si llegó. Nunca se repite. */
  }

  try {
    await deps.store.finish(id, result, providerId, reason);
  } catch {
    /* Si se pierde el cierre, la base marca 'processing' vencido como sin confirmar. */
  }
}

/** Repasa los seguimientos listos de la propietaria que inicia sesión. */
export async function sendPendingFollowUps(deps: FollowUpSendDeps): Promise<number> {
  let ids: string[];
  try {
    ids = await deps.store.pending();
  } catch {
    return 0;
  }
  for (const id of ids.slice(0, 5)) await dispatchFollowUpSend(deps, id);
  return ids.length;
}

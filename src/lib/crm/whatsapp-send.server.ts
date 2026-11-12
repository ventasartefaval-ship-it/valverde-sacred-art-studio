import { ATTENTION_POLICY_VERSION, INTRO } from "./attention-model";
import type { WhatsAppEnv } from "./whatsapp-webhook.server";
/**
 * Foto del relieve de la Sagrada Familia en el primer mensaje (asset pointer: src/assets/relieve-sagrada-familia.png.asset.json).
 * La sirve la infraestructura de assets de Lovable en el propio origen de la app.
 */
const ARTIST_PHOTO_PATH = "/__l5e/assets-v1/2ee0277d-8eba-478c-bbdc-011e6e3ce031/relieve-sagrada-familia.png";
/** WhatsApp admite como máximo 1024 caracteres de descripción junto a una imagen. */
const MAX_CAPTION = 1024;
type ReplyClaim = {
  id: string;
  body: string;
  recipient: string;
  phone_number_id: string;
  kind: "answer" | "handoff" | "stop";
};
export type WhatsAppReplyStore = {
  claim(
    id: string,
    policy: string,
    approvedAfter: string,
    initialReview: boolean,
  ): Promise<ReplyClaim | null>;
  finish(
    id: string,
    status: "accepted" | "uncertain" | "failed",
    providerId: string | null,
  ): Promise<void>;
};
type Outcome = { status: "accepted" | "uncertain" | "failed"; providerId: string | null };
/** Enlace público de la foto, o cadena vacía si el origen de la app no está bien configurado. */
function artistPhoto(env: WhatsAppEnv) {
  const origin = (env["WHATSAPP_PUBLIC_ORIGIN"] ?? "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[^\s]+$/.test(origin)) return "";
  return origin + ARTIST_PHOTO_PATH;
}
/** One transport attempt only. An uncertain result always needs a person, never an automatic retry. */
export async function dispatchWhatsAppReply(
  deps: { env: WhatsAppEnv; store: WhatsAppReplyStore; http?: typeof fetch; now?: () => number },
  id: string,
): Promise<void> {
  const env = deps.env,
    now = deps.now?.() ?? Date.now();
  const approvedAfter = env["WHATSAPP_AUTOMATION_APPROVED_AFTER"] ?? "",
    token = env["WHATSAPP_ACCESS_TOKEN"] ?? "",
    version = env["WHATSAPP_GRAPH_VERSION"] ?? "",
    phone = env["WHATSAPP_PHONE_NUMBER_ID"] ?? "";
  if (
    env["WHATSAPP_SEND_ENABLED"] !== "true" ||
    env["WHATSAPP_APPROVED_POLICY"] !== ATTENTION_POLICY_VERSION ||
    !Number.isFinite(Date.parse(approvedAfter)) ||
    Date.parse(approvedAfter) > now ||
    !token ||
    !/^v\d+\.0$/.test(version) ||
    !/^\d+$/.test(phone)
  )
    return;
  let claim: ReplyClaim | null;
  try {
    claim = await deps.store.claim(
      id,
      ATTENTION_POLICY_VERSION,
      approvedAfter,
      env["WHATSAPP_INITIAL_REVIEW_ENABLED"] !== "false",
    );
  } catch {
    return;
  }
  if (!claim) return;
  if (
    claim.id !== id ||
    claim.phone_number_id !== phone ||
    !/^\d{8,15}$/.test(claim.recipient) ||
    !claim.body ||
    claim.body.length > 4096 ||
    (claim.kind === "answer" && now >= Date.parse("2026-11-16T05:00:00Z"))
  ) {
    try {
      await deps.store.finish(id, "failed", null);
    } catch {
      /* The claim stays non-retryable. */
    }
    return;
  }
  const url = `https://graph.facebook.com/${version}/${phone}/messages`;
  const http = deps.http ?? fetch;
  /** Un solo intento de transporte. Lo que no se confirma, se informa; nunca se repite. */
  const post = async (payload: object): Promise<Outcome> => {
    try {
      const response = await http(url, {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const sent = await response.json().catch(() => null);
        const value = (sent as { messages?: { id?: unknown }[] } | null)?.messages?.[0]?.id;
        if (typeof value === "string" && value.length > 0 && value.length <= 256)
          return { status: "accepted", providerId: value };
        return { status: "uncertain", providerId: null };
      }
      const rejected = await response.json().catch(() => null);
      const code = (rejected as { error?: { code?: unknown } } | null)?.error?.code;
      const subcode = (rejected as { error?: { error_subcode?: unknown } } | null)?.error?.error_subcode;
      // Diagnostic metadata only. Never log the body, message, recipient or credentials.
      console.warn("valverde_whatsapp_send_rejected", {
        status: response.status,
        code: Number.isSafeInteger(code) ? code : null,
        subcode: Number.isSafeInteger(subcode) ? subcode : null,
      });
      // 3xx y 4xx: el proveedor respondió y no entregó nada. 5xx: no se sabe si llegó.
      return { status: response.status < 500 ? "failed" : "uncertain", providerId: null };
    } catch {
      /* Timeout o respuesta ilegible: no se sabe si llegó. Nunca se repite. */
      return { status: "uncertain", providerId: null };
    }
  };
  const photo = artistPhoto(env);
  const showPhoto =
    claim.kind === "answer" && !!photo && claim.body.startsWith(INTRO) && claim.body.length <= MAX_CAPTION;
  let result: Outcome = { status: "uncertain", providerId: null };
  if (showPhoto) {
    result = await post({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: claim.recipient,
      type: "image",
      image: { link: photo, caption: claim.body },
    });
    // Aceptada o no confirmada: aquí termina. Solo un rechazo confirmado permite intentar el texto.
    if (result.status !== "failed") {
      try {
        await deps.store.finish(id, result.status, result.providerId);
      } catch {
        /* Never resend an unconfirmed accepted request. */
      }
      return;
    }
  }
  result = await post({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: claim.recipient,
    type: "text",
    text: { body: claim.body, preview_url: false },
  });
  try {
    await deps.store.finish(id, result.status, result.providerId);
  } catch {
    /* Never resend an unconfirmed accepted request. */
  }
}

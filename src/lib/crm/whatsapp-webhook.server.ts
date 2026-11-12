import {
  initialAttentionState,
  planAttention,
  ATTENTION_POLICY_VERSION,
  INTRO_QUESTION,
  PREVIOUS_INTRO_QUESTIONS,
  PAYMENT_QUESTION,
  type AttentionPlan,
  type AttentionState,
} from "./attention-model";
import {
  parseWhatsAppInbound,
  validWhatsAppSignature,
  type WhatsAppInbound,
} from "./whatsapp-inbound";
export const WHATSAPP_WEBHOOK = "/api/crm/whatsapp/webhook";
export type InboundSnapshot = {
  version: number;
  state: AttentionState;
  latestAt: string;
  /** Último mensaje que el asistente dejó efectivamente enviado: determina qué se ofreció. */
  lastReply?: string | null;
} | null;
export interface WhatsAppInboxStore {
  snapshot(customerId: string): Promise<InboundSnapshot>;
  save(
    event: WhatsAppInbound,
    snapshot: InboundSnapshot,
    plan: AttentionPlan,
  ): Promise<{ duplicate: boolean }>;
}
export type WhatsAppEnv = Record<string, string | undefined>;
const configured = (env: WhatsAppEnv) =>
  env["WHATSAPP_RECEIVE_ENABLED"] === "true" &&
  !!env["WHATSAPP_APP_SECRET"] &&
  !!env["WHATSAPP_VERIFY_TOKEN"] &&
  /^\d+$/.test(env["WHATSAPP_BUSINESS_ID"] ?? "") &&
  /^\d+$/.test(env["WHATSAPP_PHONE_NUMBER_ID"] ?? "") &&
  /^[a-f0-9-]{36}$/i.test(env["WHATSAPP_OWNER_USER_ID"] ?? "") &&
  /^https:\/\//.test(env["WHATSAPP_PUBLIC_ORIGIN"] ?? "") &&
  (env["WHATSAPP_APPROVED_AD_IDS"] ?? "").split(",").every((x) => /^\d+$/.test(x.trim()));
async function limitedBody(request: Request): Promise<Uint8Array> {
  if (Number(request.headers.get("content-length") ?? 0) > 262144) throw new Error("body limit");
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      size += r.value.length;
      if (size > 262144) {
        await reader.cancel();
        throw new Error("body limit");
      }
      chunks.push(r.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.length;
  }
  return bytes;
}
export function createWhatsAppWebhook(deps: {
  env: WhatsAppEnv;
  store: WhatsAppInboxStore;
  now?: () => number;
}) {
  const { env, store } = deps;
  const reply = (body: object, status = 200) =>
    Response.json(body, {
      status,
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname !== WHATSAPP_WEBHOOK) return reply({ error: "No disponible." }, 404);
    if (!configured(env) || url.origin !== env["WHATSAPP_PUBLIC_ORIGIN"])
      return reply({ error: "Recepción pendiente de configuración y aprobación." }, 503);
    if (request.method === "GET") {
      const token = url.searchParams.get("hub.verify_token");
      if (
        url.searchParams.get("hub.mode") !== "subscribe" ||
        token !== env["WHATSAPP_VERIFY_TOKEN"]
      )
        return reply({ error: "Verificación no válida." }, 403);
      const challenge = url.searchParams.get("hub.challenge") ?? "";
      if (!/^\d{1,100}$/.test(challenge)) return reply({ error: "Verificación no válida." }, 400);
      return new Response(challenge, {
        headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
      });
    }
    if (request.method !== "POST") return reply({ error: "Método no permitido." }, 405);
    let body: Uint8Array;
    try {
      body = await limitedBody(request);
    } catch {
      return reply({ error: "Mensaje demasiado grande." }, 413);
    }
    if (
      !(await validWhatsAppSignature(
        body,
        request.headers.get("x-hub-signature-256"),
        env["WHATSAPP_APP_SECRET"]!,
      ))
    )
      return reply({ error: "Firma no válida." }, 401);
    let events: WhatsAppInbound[];
    try {
      events = parseWhatsAppInbound(
        JSON.parse(new TextDecoder().decode(body)),
        {
          businessId: env["WHATSAPP_BUSINESS_ID"]!,
          phoneNumberId: env["WHATSAPP_PHONE_NUMBER_ID"]!,
        },
        deps.now?.(),
      );
    } catch {
      return reply({ error: "No se pudo registrar el mensaje. Requiere revisión." }, 422);
    }
    const ads = new Set(env["WHATSAPP_APPROVED_AD_IDS"]!.split(",").map((x) => x.trim()));
    try {
      for (const event of events) {
        const prior = await store.snapshot(event.customerId);
        const testStarted = Date.parse(env["WHATSAPP_TEST_STARTED_AT"] ?? "");
        const receivedNow = deps.now?.() ?? Date.now();
        const controlledTest =
          !prior &&
          /^\d{8,15}$/.test(env["WHATSAPP_TEST_CUSTOMER_ID"] ?? "") &&
          event.customerId === env["WHATSAPP_TEST_CUSTOMER_ID"] &&
          Number.isFinite(testStarted) &&
          receivedNow >= testStarted &&
          receivedNow - testStarted < 30 * 60 * 1000 &&
          Date.parse(event.occurredAt) >= testStarted;
        const approvedMedallionQuery =
          !event.adId &&
          event.kind === "text" &&
          env["WHATSAPP_APPROVED_POLICY"] === ATTENTION_POLICY_VERSION &&
          /\bmedallon\s+escultorico\b/.test(
            event.text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
          );
        if (
          !prior &&
          (!event.adId || !ads.has(event.adId)) &&
          !controlledTest &&
          !approvedMedallionQuery
        )
          continue;
        const state = prior?.state ?? initialAttentionState();
        // Qué se ofreció se deduce de lo que realmente se envió, no de un estado guardado.
        if (prior?.lastReply) {
          const lastReply = prior.lastReply;
          state.infoOffered = [INTRO_QUESTION, ...PREVIOUS_INTRO_QUESTIONS].some((q) => lastReply.includes(q));
          state.paymentOffered = prior.lastReply.includes(PAYMENT_QUESTION);
        }
        const stale = !!prior && event.occurredAt < prior.latestAt;
        const plan = stale
          ? { state, replyDraft: null, handoff: null }
          : event.kind !== "text" || event.text.length > 4000
            ? {
                state: {
                  ...state,
                  mode: state.mode === "stopped" ? ("stopped" as const) : ("human" as const),
                  awaitingPiece: false,
                },
                replyDraft: null,
                handoff:
                  state.mode === "stopped"
                    ? null
                    : {
                        reason: "Mensaje que requiere atención personal",
                        requestedPiece: null,
                        message: event.text,
                      },
              }
            : planAttention({ state, text: event.text, enabled: true, eligibleConversation: true });
        if (controlledTest && plan.replyDraft && plan.state.mode !== "stopped") {
          // One controlled reply, under owner review. It never becomes a sales projection.
          plan.state = { ...plan.state, mode: "human", medallionExplained: false };
          plan.handoff = {
            reason:
              "[PRUEBA] Revisar la respuesta antes de enviarla; después queda bajo atención personal",
            requestedPiece: "[PRUEBA] Conexión de WhatsApp",
            message: event.text,
          };
        }
        await store.save(event, prior, plan);
      }
      // Success means durable receipt only. This endpoint never sends a message.
      return reply({ received: true });
    } catch {
      // Never acknowledge a lost or uncertain durable write. Provider retries use its message ID.
      return reply(
        { error: "No se pudo confirmar el registro. Reintento del proveedor requerido." },
        503,
      );
    }
  };
}

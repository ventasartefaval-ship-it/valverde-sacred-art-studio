import { dispatchWhatsAppReply } from "./whatsapp-send.server";
import {
  createWhatsAppWebhook,
  type InboundSnapshot,
  type WhatsAppEnv,
  type WhatsAppInboxStore,
} from "./whatsapp-webhook.server";
export function createWhatsAppStore(
  env: WhatsAppEnv,
  http: typeof fetch = fetch,
): WhatsAppInboxStore & { dispatchReply(id: string): Promise<void> } {
  const base = (env["SUPABASE_URL"] ?? env["VITE_SUPABASE_URL"] ?? "").replace(/\/$/, "");
  const key = env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
  const owner = env["WHATSAPP_OWNER_USER_ID"] ?? "",
    phone = env["WHATSAPP_PHONE_NUMBER_ID"] ?? "";
  async function call(path: string, method = "GET", body?: object) {
    if (
      !/^https:\/\/[^/]+$/.test(base) ||
      !key ||
      !/^[a-f0-9-]{36}$/i.test(owner) ||
      !/^\d+$/.test(phone)
    )
      throw new Error("WhatsApp storage is not configured");
    const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
    if (!key.startsWith("sb_secret_")) headers["Authorization"] = "Bearer " + key;
    const response = await http(base + "/rest/v1/" + path, {
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("WhatsApp storage unavailable");
    return response.json();
  }
  async function dispatchReply(id: string): Promise<void> {
    await dispatchWhatsAppReply(
      {
        env,
        http,
        store: {
          claim: (id, policy, approvedAfter, initialReview) =>
            call("rpc/crm_whatsapp_claim_reply", "POST", {
              p_owner: owner,
              p_id: id,
              p_policy: policy,
              p_approved_after: approvedAfter,
              p_initial_review: initialReview,
            }),
          finish: async (id, status, providerId) => {
            await call("rpc/crm_whatsapp_finish_reply", "POST", {
              p_owner: owner,
              p_id: id,
              p_status: status,
              p_provider: providerId,
            });
          },
        },
      },
      id,
    );
  }
  return {
    dispatchReply,
    async snapshot(customerId): Promise<InboundSnapshot> {
      if (!/^\d{8,15}$/.test(customerId)) throw new Error("Invalid customer");
      const params = new URLSearchParams({
        select:
          "version,mode,awaiting_piece,medallion_explained,latest_at,opportunity:crm_opportunities(city)",
        owner_user_id: "eq." + owner,
        phone_number_id: "eq." + phone,
        customer_id: "eq." + customerId,
        limit: "1",
      });
      const rows = await call("crm_whatsapp_conversations?" + params);
      if (!Array.isArray(rows)) throw new Error("Invalid snapshot");
      const row = rows[0];
      if (!row) return null;
      if (
        !["automatic", "human", "stopped"].includes(row.mode) ||
        !Number.isSafeInteger(row.version) ||
        typeof row.awaiting_piece !== "boolean" ||
        typeof row.medallion_explained !== "boolean" ||
        !Number.isFinite(Date.parse(row.latest_at))
      )
        throw new Error("Invalid snapshot");
      return {
        version: row.version,
        state: {
          mode: row.mode,
          awaitingPiece: row.awaiting_piece,
          medallionExplained: row.medallion_explained,
          city: typeof row.opportunity?.city === "string" ? row.opportunity.city : "",
        },
        latestAt: row.latest_at,
      };
    },
    async save(event, prior, plan) {
      const result = await call("rpc/crm_whatsapp_receive", "POST", {
        p_owner: owner,
        p_phone: phone,
        p_customer: event.customerId,
        p_provider: event.providerId,
        p_name: event.name,
        p_kind: event.kind,
        p_text: event.text,
        p_occurred: event.occurredAt,
        p_ad: event.adId,
        p_version: prior?.version ?? null,
        p_state: plan.state,
        p_handoff: plan.handoff,
        p_reply: plan.replyDraft,
      });
      if (typeof result?.duplicate !== "boolean" || typeof result?.conversation_id !== "string")
        throw new Error("Unconfirmed inbound write");
      if (typeof result.outbox_id === "string") {
        await dispatchReply(result.outbox_id);
      }
      return result;
    },
  };
}
export const handleWhatsAppWebhook = (request: Request) =>
  createWhatsAppWebhook({ env: process.env, store: createWhatsAppStore(process.env) })(request);

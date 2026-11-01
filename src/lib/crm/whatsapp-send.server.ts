import { ATTENTION_POLICY_VERSION } from "./attention-model";
import {
  catalogCaption,
  catalogReplyMatches,
  decodeCatalogReply,
  isCatalogReply,
  readApprovedCatalog,
} from "./catalog-model";
import type { WhatsAppEnv } from "./whatsapp-webhook.server";
type ReplyClaim = {
  id: string;
  body: string;
  recipient: string;
  phone_number_id: string;
  kind: "answer" | "handoff" | "stop";
};
export type WhatsAppReplyStore = {
  /** Required for a media batch; rechecks human takeover and newer inbound context. */
  canContinue?(id: string): Promise<boolean>;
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
  const catalog = decodeCatalogReply(claim.body);
  const catalogAllowed = catalogReplyMatches(catalog, readApprovedCatalog(env, now));
  if (
    claim.id !== id ||
    claim.phone_number_id !== phone ||
    !/^\d{8,15}$/.test(claim.recipient) ||
    !claim.body ||
    claim.body.length > 4096 ||
    (claim.kind === "answer" && now >= Date.parse("2026-11-16T05:00:00Z")) ||
    (isCatalogReply(claim.body) &&
      (!catalog || !catalogAllowed || claim.kind !== "handoff" || !deps.store.canContinue))
  ) {
    try {
      await deps.store.finish(id, "failed", null);
    } catch {
      /* The claim stays non-retryable. */
    }
    return;
  }
  let result: "accepted" | "uncertain" | "failed" = "uncertain",
    providerId: string | null = null;
  let accepted = 0;
  try {
    const payloads = catalog
      ? catalog.items.map((item, index) => ({
          type: item.type,
          [item.type]: {
            id: item.mediaId,
            caption: catalogCaption(item, index, catalog.items.length),
          },
        }))
      : [{ type: "text", text: { body: claim.body, preview_url: false } }];
    for (const payload of payloads) {
      if (
        catalog &&
        (!catalogReplyMatches(catalog, readApprovedCatalog(env, deps.now?.() ?? Date.now())) ||
          !(await deps.store.canContinue!(id)))
      ) {
        result = accepted ? "uncertain" : "failed";
        break;
      }
      const response = await (deps.http ?? fetch)(
        `https://graph.facebook.com/${version}/${phone}/messages`,
        {
          method: "POST",
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: claim.recipient,
            ...payload,
          }),
          redirect: "error",
          signal: AbortSignal.timeout(8000),
        },
      );
      if (response.ok) {
        const payload = await response.json();
        const value = payload?.messages?.[0]?.id;
        if (typeof value === "string" && value.length > 0 && value.length <= 256) {
          result = "accepted";
          providerId = value;
          accepted++;
        } else {
          result = "uncertain";
          break;
        }
      } else {
        result = accepted || response.status >= 500 ? "uncertain" : "failed";
        break;
      }
    }
  } catch {
    result = "uncertain";
    /* No second request after a timeout or unknown provider response. */
  }
  try {
    await deps.store.finish(id, result, providerId);
  } catch {
    /* Never resend an unconfirmed accepted request. */
  }
}

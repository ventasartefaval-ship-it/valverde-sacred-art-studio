/** Official webhook envelope parser; no network, credentials, downloads or sending. */
export type WhatsAppInbound = {
  providerId: string;
  phoneNumberId: string;
  customerId: string;
  name: string;
  text: string;
  kind: string;
  occurredAt: string;
  adId: string | null;
};
const obj = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown, max: number): string =>
  typeof x === "string" && x.length <= max ? x : "";
export function parseWhatsAppInbound(
  payload: unknown,
  config: { businessId: string; phoneNumberId: string },
  now = Date.now(),
): WhatsAppInbound[] {
  const root = obj(payload);
  if (root["object"] !== "whatsapp_business_account") return [];
  const rows: WhatsAppInbound[] = [];
  for (const entryRaw of list(root["entry"])) {
    const entry = obj(entryRaw);
    if (entry["id"] !== config.businessId) continue;
    for (const changeRaw of list(entry["changes"])) {
      const change = obj(changeRaw),
        value = obj(change["value"]);
      if (
        change["field"] !== "messages" ||
        value["messaging_product"] !== "whatsapp" ||
        obj(value["metadata"])["phone_number_id"] !== config.phoneNumberId
      )
        continue;
      for (const messageRaw of list(value["messages"])) {
        const message = obj(messageRaw);
        const providerId = str(message["id"], 256),
          customerId = str(message["from"], 32);
        const timestamp = str(message["timestamp"], 16);
        if (!providerId || !/^\d{8,15}$/.test(customerId) || !/^\d{1,12}$/.test(timestamp))
          throw new Error("Invalid inbound envelope");
        const time = Number(timestamp) * 1000;
        if (!Number.isFinite(time) || time < 1577836800000 || time > now + 300000)
          throw new Error("Invalid inbound time");
        const kind = str(message["type"], 40);
        if (!kind) throw new Error("Missing message type");
        const text =
          kind === "text"
            ? str(obj(message["text"])["body"], 10000)
            : "[Mensaje de tipo " + kind + "]";
        if (!text) throw new Error("Message cannot be stored without content");
        const contact = list(value["contacts"])
          .map(obj)
          .find((x) => x["wa_id"] === customerId);
        const name = str(obj(contact?.["profile"])["name"], 160).trim();
        const referral = obj(message["referral"]);
        const sourceId = str(referral["source_id"], 40);
        rows.push({
          providerId,
          customerId,
          phoneNumberId: config.phoneNumberId,
          name,
          text,
          kind,
          occurredAt: new Date(time).toISOString(),
          adId: referral["source_type"] === "ad" && /^\d+$/.test(sourceId) ? sourceId : null,
        });
        if (rows.length > 100) throw new Error("Too many inbound messages");
      }
    }
  }
  return rows;
}
export async function validWhatsAppSignature(
  body: Uint8Array,
  header: string | null,
  secret: string,
): Promise<boolean> {
  if (!header || !/^sha256=[a-f0-9]{64}$/i.test(header) || !secret) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, body as Uint8Array<ArrayBuffer>),
  );
  const supplied = Uint8Array["from"](header.slice(7).match(/../g)!, (x) => parseInt(x, 16));
  let mismatch = 0;
  for (let i = 0; i < digest.length; i++) mismatch |= digest[i]! ^ supplied[i]!;
  return mismatch === 0;
}

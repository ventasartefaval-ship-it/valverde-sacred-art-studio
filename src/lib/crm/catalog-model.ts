/** Approved product media only. No URLs, credentials or customer-supplied media IDs. */
export type CatalogMedia = {
  key: string;
  title: string;
  type: "image" | "video";
  mediaId: string;
};
export type ApprovedCatalog = {
  version: 1;
  revision: string;
  category: "ultima_cena";
  ownerUserId: string;
  phoneNumberId: string;
  approvedAt: string;
  expiresAt: string;
  items: CatalogMedia[];
};
export type CatalogReply = {
  revision: string;
  category: "ultima_cena";
  items: CatalogMedia[];
};
const prefix = "[VALVERDE_MEDIA_V1]\n";
const record = (x: unknown): Record<string, unknown> | null =>
  !!x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
function items(value: unknown): CatalogMedia[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 5) return null;
  const result: CatalogMedia[] = [];
  for (const raw of value) {
    const r = record(raw);
    if (
      !r ||
      Object.keys(r).some((k) => !["key", "title", "type", "mediaId"].includes(k)) ||
      typeof r["key"] !== "string" ||
      !/^[a-zA-Z0-9_-]{1,40}$/.test(r["key"]) ||
      typeof r["title"] !== "string" ||
      !r["title"].trim() ||
      r["title"].length > 160 ||
      !["image", "video"].includes(String(r["type"])) ||
      typeof r["mediaId"] !== "string" ||
      !/^[0-9]{1,40}$/.test(r["mediaId"])
    )
      return null;
    result.push({
      key: r["key"],
      title: r["title"].trim(),
      type: r["type"] as CatalogMedia["type"],
      mediaId: r["mediaId"],
    });
  }
  if (
    new Set(result.map((x) => x.key)).size !== result.length ||
    new Set(result.map((x) => x.mediaId)).size !== result.length
  )
    return null;
  return result;
}
export function readApprovedCatalog(
  env: Record<string, string | undefined>,
  now = Date.now(),
): ApprovedCatalog | null {
  if (env["WHATSAPP_CATALOG_ENABLED"] !== "true") return null;
  const source = env["WHATSAPP_LAST_SUPPER_CATALOG"] ?? "";
  if (!source || source.length > 4096) return null;
  try {
    const r = record(JSON.parse(source));
    const media = items(r?.["items"]);
    if (
      !r ||
      !media ||
      r["version"] !== 1 ||
      r["category"] !== "ultima_cena" ||
      typeof r["revision"] !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(r["revision"]) ||
      r["ownerUserId"] !== env["WHATSAPP_OWNER_USER_ID"] ||
      r["phoneNumberId"] !== env["WHATSAPP_PHONE_NUMBER_ID"] ||
      typeof r["ownerUserId"] !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(r["ownerUserId"]) ||
      typeof r["phoneNumberId"] !== "string" ||
      !/^[0-9]+$/.test(r["phoneNumberId"]) ||
      typeof r["approvedAt"] !== "string" ||
      typeof r["expiresAt"] !== "string"
    )
      return null;
    const start = Date.parse(r["approvedAt"]),
      end = Date.parse(r["expiresAt"]);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start > now ||
      end <= now ||
      end <= start ||
      end - start > 30 * 86400000
    )
      return null;
    return {
      version: 1,
      revision: r["revision"],
      category: "ultima_cena",
      ownerUserId: r["ownerUserId"],
      phoneNumberId: r["phoneNumberId"],
      approvedAt: r["approvedAt"],
      expiresAt: r["expiresAt"],
      items: media,
    };
  } catch {
    return null;
  }
}
export function encodeCatalogReply(catalog: ApprovedCatalog): string {
  return (
    prefix +
    JSON.stringify({
      category: catalog.category,
      revision: catalog.revision,
      items: catalog.items,
    })
  );
}
export const isCatalogReply = (body: string) => body.startsWith(prefix.trim());
export function decodeCatalogReply(body: string): CatalogReply | null {
  if (!body.startsWith(prefix) || body.length > 4096) return null;
  try {
    const r = record(JSON.parse(body.slice(prefix.length)));
    const media = items(r?.["items"]);
    if (
      !r ||
      !media ||
      r["category"] !== "ultima_cena" ||
      typeof r["revision"] !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(r["revision"])
    )
      return null;
    return { category: "ultima_cena", revision: r["revision"], items: media };
  } catch {
    return null;
  }
}
export function catalogReplyMatches(
  reply: CatalogReply | null,
  approved: ApprovedCatalog | null,
): boolean {
  return (
    !!reply &&
    !!approved &&
    reply.revision === approved.revision &&
    JSON.stringify(reply.items) === JSON.stringify(approved.items)
  );
}
export function catalogCaption(item: CatalogMedia, index: number, total: number): string {
  return (
    "Última Cena · Opción " +
    (index + 1) +
    ": " +
    item.title +
    (index === total - 1
      ? "\n¿Cuál de estas opciones te interesa? Si prefieres otra, el taller continuará contigo."
      : "")
  );
}

// Solo servidor. La correspondencia de Zoho Mail sigue separada de las campañas.
import { authorizationUrl } from "./zoho.server";

export const CAMPAIGN_SCOPES =
  "ZohoMail.accounts.READ,ZohoCampaigns.campaign.READ,ZohoCampaigns.campaign.UPDATE";
export const campaignAuthorizationUrl = (state: string) => authorizationUrl(state, CAMPAIGN_SCOPES);
const HOSTS: Record<string, string> = {
  us: "campaigns.zoho.com",
  eu: "campaigns.zoho.eu",
  in: "campaigns.zoho.in",
  au: "campaigns.zoho.com.au",
  jp: "campaigns.zoho.jp",
  ca: "campaigns.zohocloud.ca",
};
export const INSTITUTIONAL_EMAIL = "info@valverdesacrum.online";
export interface CampaignSummary {
  key: string;
  name: string;
  status: string;
  preview: string;
}
export interface CampaignSnapshot extends CampaignSummary {
  revision?: string;
  subject: string;
  from: string;
  replyTo: string;
  count: number;
  lists: { key: string; name: string; count: number }[];
}
export class CampaignError extends Error {}
export class CampaignRejection extends CampaignError {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
function host() {
  const value = HOSTS[process.env["ZOHO_REGION"] || ""];
  if (!value) throw new CampaignError("Región de Zoho Campaigns no configurada.");
  return value;
}
function key(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{8,200}$/.test(value))
    throw new CampaignError("Identificador de campaña no válido.");
  return value;
}
function preview(value: unknown) {
  if (typeof value !== "string" || !value) return "";
  try {
    const url = new URL(value.startsWith("https://") ? value : `https://${value}`);
    return url.protocol === "https:" && url.hostname === host() && !url.username && !url.password
      ? url.toString()
      : "";
  } catch {
    return "";
  }
}
const ERRORS: Record<string, string> = {
  "6101": "No hay campañas en Zoho Campaigns.",
  "6600": "Zoho indica que esta campaña ya fue enviada.",
  "6605": "Cambió el estado de la campaña. Consulte Zoho antes de continuar.",
  "6608": "Cambió la lista después de la revisión. Revise la campaña en Zoho.",
  "6609": "Cambió el contenido después de la revisión. Revise la campaña en Zoho.",
  "6611": "La campaña necesita la revisión de Zoho antes de enviarse.",
  "6606": "La campaña no tiene destinatarios seleccionados.",
  "6301": "Zoho no reconoce esta campaña.",
};
export async function campaignsApi(
  accessToken: string,
  operation: "recentcampaigns" | "getcampaigndetails" | "sendcampaign",
  parameters: Record<string, string> = {},
) {
  const response = await fetch(`https://${host()}/api/v1.1/${operation}`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Zoho-oauthtoken ${accessToken}` },
    body: new URLSearchParams({ resfmt: "JSON", ...parameters }),
  });
  const json = await response.json();
  const data = json.response ?? json;
  if (response.ok && ["6606", "6608", "6609", "6611", "6301"].includes(String(data.code)))
    throw new CampaignRejection(
      String(data.code),
      ERRORS[String(data.code)] || "Zoho rechazó esta solicitud.",
    );
  if (!response.ok || !["0", "200"].includes(String(data.code)))
    throw new CampaignError(
      ERRORS[String(data.code)] ||
        "Zoho rechazó la operación. Revise la campaña y los permisos en Zoho Campaigns.",
    );
  return data;
}
export async function recentCampaigns(token: string): Promise<CampaignSummary[]> {
  const data = await campaignsApi(token, "recentcampaigns", {
    sort: "desc",
    fromindex: "1",
    range: "50",
    status: "all",
  });
  if (!Array.isArray(data.recent_campaigns))
    throw new CampaignError("Zoho no devolvió una lista de campañas reconocible.");
  return data.recent_campaigns.map((item: Record<string, unknown>) => ({
    key: key(item["campaign_key"]),
    name: String(item["campaign_name"] || ""),
    status: String(item["campaign_status"] || ""),
    preview: preview(item["campaign_preview"]),
  }));
}
export async function campaignDetails(
  token: string,
  campaignKey: string,
): Promise<CampaignSnapshot> {
  const campaigns = await recentCampaigns(token);
  const summary = campaigns.find((c) => c.key === key(campaignKey));
  if (!summary) throw new CampaignError("Seleccione una de las campañas recientes de su cuenta.");
  const data = await campaignsApi(token, "getcampaigndetails", {
    campaignkey: summary.key,
    campaigntype: "normal",
  });
  const details = data["campaign-details"];
  if (
    !Array.isArray(details) ||
    details.length !== 1 ||
    !Array.isArray(data.associated_mailing_lists)
  )
    throw new CampaignError("Zoho no devolvió los datos necesarios para revisar el envío.");
  const item = details[0];
  // Campaigns 3.0 usa total_subscribers_count; la API anterior usa los otros campos.
  const rawCount =
    data.total_subscribers_count ?? data.total_contacts_count ?? data.campaign_contacts_size;
  const count =
    typeof rawCount === "number" || (typeof rawCount === "string" && /^\d+$/.test(rawCount))
      ? Number(rawCount)
      : NaN;
  if (!Number.isSafeInteger(count) || count < 0)
    throw new CampaignError("Zoho no confirmó el número de destinatarios.");
  return {
    ...summary,
    revision: String(item.modified_time ?? item.updated_time ?? ""),
    preview: preview(item.campaign_preview) || summary.preview,
    name: String(item.campaign_name || summary.name),
    status: String(data.campaign_status || summary.status),
    subject: String(item.email_subject || ""),
    from: String(item.email_from || "").toLowerCase(),
    replyTo: String(item.reply_to || "").toLowerCase(),
    count,
    lists: data.associated_mailing_lists
      .map((list: Record<string, unknown>) => ({
        key: key(list["listkey"]),
        name: String(list["listname"] || ""),
        count: Number(list["contactscount"]),
      }))
      .sort((a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key)),
  };
}
export function assertReady(campaign: CampaignSnapshot) {
  if (campaign.from !== INSTITUTIONAL_EMAIL || campaign.replyTo !== INSTITUTIONAL_EMAIL)
    throw new CampaignError("El remitente y la respuesta deben ser el correo institucional.");
  if (
    !campaign.subject.trim() ||
    campaign.count < 1 ||
    campaign.count > 2000 ||
    !campaign.lists.length
  )
    throw new CampaignError("Revise el asunto y la lista de destinatarios en Zoho Campaigns.");
  // El proveedor controla bajas, consentimiento, autenticación y cambios tras la revisión.
  // La revisión local autoriza una solicitud; Zoho decide si puede enviarla.
  // Draft no significa rechazo del proveedor. Su API aplica la revisión y puede devolver 6611.
  // Nunca cambiar artificialmente el estado, ni repetir campañas activas o ya enviadas.
  if (!["draft", "reviewed"].includes(campaign.status.toLowerCase()))
    throw new CampaignError(
      "La campaña ya está en curso, enviada o no admite un nuevo lanzamiento. Consulte su estado en Zoho.",
    );
}
export async function dispatchCampaign(token: string, campaignKey: string) {
  const data = await campaignsApi(token, "sendcampaign", { campaignkey: key(campaignKey) });
  const status = String(data.campaign_status || "");
  if (!["inprogress", "sent"].includes(status.toLowerCase()))
    throw new CampaignError(
      "Zoho no confirmó el inicio del envío. Consulte su estado antes de repetirlo.",
    );
  return status;
}

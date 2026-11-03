/** Seguimientos del CRM: agrupación por fecha y reglas de detención. Sin envíos. */
import { ecuadorToday, isOpen, whatsappContact, type Opportunity } from "./model";

export type ClientRef = { id: string; name: string; phone: string; whatsapp: string; code?: string };
export type ConversationRef = {
  id: string;
  name: string;
  customer_id: string;
  opportunity_id: string;
  mode: "automatic" | "human" | "stopped";
  needs_attention: boolean;
  requested_piece: string | null;
  latest_at: string;
};

/** Mismos dígitos que usa el botón de WhatsApp (09xxxxxxxx → 5939xxxxxxxx). */
export const phoneKey = (phone: string | null | undefined): string =>
  whatsappContact(phone ?? "") ?? "";

export function addDays(day: string, days: number): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type FollowUpGroups = {
  overdue: Opportunity[];
  today: Opportunity[];
  upcoming: Opportunity[];
  later: Opportunity[];
  noDate: Opportunity[];
};

/** Solo oportunidades abiertas y no archivadas; "próximos" = siguientes 7 días. */
export function groupFollowUps(rows: Opportunity[], today = ecuadorToday()): FollowUpGroups {
  const g: FollowUpGroups = { overdue: [], today: [], upcoming: [], later: [], noDate: [] };
  const limit = addDays(today, 7);
  for (const r of rows) {
    if (r.archived || !isOpen(r.stage)) continue;
    const d = r.next_follow_up;
    if (!d) g.noDate.push(r);
    else if (d < today) g.overdue.push(r);
    else if (d === today) g.today.push(r);
    else if (d <= limit) g.upcoming.push(r);
    else g.later.push(r);
  }
  const byDate = (a: Opportunity, b: Opportunity) =>
    (a.next_follow_up ?? "").localeCompare(b.next_follow_up ?? "") ||
    a.contact_name.localeCompare(b.contact_name);
  for (const list of Object.values(g)) list.sort(byDate);
  return g;
}

/** Busca la ficha por teléfono; si hay varias con el mismo número, usa la vinculada. */
export function findClient(
  opportunity: Pick<Opportunity, "client_id" | "phone">,
  clients: ClientRef[],
): ClientRef | null {
  if (opportunity.client_id) {
    const linked = clients.find((c) => c.id === opportunity.client_id);
    if (linked) return linked;
  }
  const key = phoneKey(opportunity.phone);
  if (!key) return null;
  return clients.find((c) => phoneKey(c.whatsapp || c.phone) === key) ?? null;
}

/** Teléfonos con más de una ficha: se informan, nunca se fusionan solos. */
export function duplicatePhones(clients: ClientRef[]): string[] {
  const seen = new Map<string, number>();
  for (const c of clients) {
    const k = phoneKey(c.whatsapp || c.phone);
    if (k) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return [...seen].filter(([, n]) => n > 1).map(([k]) => k);
}

export type WhatsAppLead = {
  conversationId: string;
  opportunityId: string;
  name: string;
  phone: string;
  artwork: string;
  lastMessageAt: string;
  stage: Opportunity["stage"] | "Sin oportunidad";
  client: ClientRef | null;
  needsAttention: boolean;
};

export function whatsappLeads(
  conversations: ConversationRef[],
  opportunities: Opportunity[],
  clients: ClientRef[],
): WhatsAppLead[] {
  const byId = new Map(opportunities.map((o) => [o.id, o]));
  return conversations
    .map((c) => {
      const o = byId.get(c.opportunity_id);
      const phone = o?.phone || c.customer_id;
      return {
        conversationId: c.id,
        opportunityId: c.opportunity_id,
        name: o?.contact_name || c.name || "Contacto de WhatsApp",
        phone,
        artwork: o?.artwork || c.requested_piece || "",
        lastMessageAt: c.latest_at,
        stage: o?.stage ?? ("Sin oportunidad" as const),
        client: findClient({ client_id: o?.client_id ?? null, phone }, clients),
        needsAttention: c.needs_attention,
      };
    })
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
}

export type StopReason =
  | "Cliente respondió"
  | "Venta confirmada"
  | "No concretado"
  | "Pidió no recibir mensajes"
  | "Atención personal"
  | "Archivada";

/**
 * Motivo por el que un seguimiento automático futuro NO debe enviarse.
 * `plannedAt` es cuándo se programó; un mensaje del cliente posterior lo cancela.
 */
export function followUpStopReason(
  opportunity: Pick<Opportunity, "stage" | "archived">,
  conversation: Pick<ConversationRef, "mode" | "latest_at"> | null,
  plannedAt: string,
): StopReason | null {
  if (opportunity.stage === "Venta confirmada") return "Venta confirmada";
  if (opportunity.stage === "No concretado") return "No concretado";
  if (opportunity.archived) return "Archivada";
  if (conversation?.mode === "stopped") return "Pidió no recibir mensajes";
  if (conversation?.mode === "human") return "Atención personal";
  if (conversation && Date.parse(conversation.latest_at) > Date.parse(plannedAt))
    return "Cliente respondió";
  return null;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- reviewed additive CRM tables */
import { supabase } from "@/integrations/supabase/client";
export type InboxConversation = {
  id: string;
  name: string;
  customer_id: string;
  opportunity_id: string;
  mode: "automatic" | "human" | "stopped";
  needs_attention: boolean;
  handoff_reason: string;
  requested_piece: string | null;
  latest_at: string;
  version: number;
};
export type InboxMessage = { id: string; body: string; occurred_at: string; kind: string };
export type InboxReply = {
  id: string;
  body: string;
  created_at: string;
  status: string;
  reviewed_at: string | null;
};
export type InboxDetail = { messages: InboxMessage[]; replies: InboxReply[] };
export interface InboxApi {
  list(): Promise<InboxConversation[]>;
  detail(id: string): Promise<InboxDetail>;
  takeover(id: string, version: number): Promise<void>;
  review(id: string): Promise<{ status: string }>;
}
const db = supabase as any;
const errorMessage = (e: { code?: string } | null) =>
  ["42P01", "PGRST205", "PGRST202"].includes(e?.code ?? "")
    ? "La bandeja de WhatsApp necesita terminar su conexión. Tus conversaciones siguen en WhatsApp Business."
    : "No se pudo cargar WhatsApp. Actualiza para volver a intentarlo.";
// Cuántos mensajes envió el cliente en cada conversación (solo entrantes).
export async function inboundMessageCounts(): Promise<Record<string, number>> {
  const { data, error } = await db.from("crm_whatsapp_messages").select("conversation_id").limit(5000);
  if (error) throw new Error(errorMessage(error));
  const counts: Record<string, number> = {};
  for (const row of data ?? []) counts[row.conversation_id] = (counts[row.conversation_id] ?? 0) + 1;
  return counts;
}
export const inboxApi: InboxApi = {
  async list() {
    const { data, error } = await db
      .from("crm_whatsapp_conversations")
      .select(
        "id,name,customer_id,opportunity_id,mode,needs_attention,handoff_reason,requested_piece,latest_at,version",
      )
      .order("latest_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(errorMessage(error));
    return data ?? [];
  },
  async detail(id) {
    const [messages, replies] = await Promise.all([
      db
        .from("crm_whatsapp_messages")
        .select("id,body,occurred_at,kind")
        .eq("conversation_id", id)
        .order("occurred_at", { ascending: false })
        .limit(200),
      db
        .from("crm_whatsapp_outbox")
        .select("id,body,created_at,status,reviewed_at")
        .eq("conversation_id", id)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    if (messages.error || replies.error)
      throw new Error(
        "No se pudo cargar la conversación completa. Actualiza antes de revisar una respuesta.",
      );
    return { messages: messages.data ?? [], replies: replies.data ?? [] };
  },
  async takeover(id, version) {
    const { error } = await db.rpc("crm_whatsapp_takeover", { p_id: id, p_version: version });
    if (error)
      throw new Error(
        "No se pudo confirmar el pase. Actualiza la conversación antes de intentarlo de nuevo.",
      );
  },
  async review(id) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Inicia sesión en Valverde.");
    const { reviewWhatsAppReply } = await import("./whatsapp-review.functions");
    return reviewWhatsAppReply({
      data: { id },
      headers: { Authorization: "Bearer " + data.session.access_token },
    });
  },
};

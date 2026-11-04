/* eslint-disable @typescript-eslint/no-explicit-any -- tablas de seguimiento pendientes de tipos generados */
import { supabase } from "@/integrations/supabase/client";
import { FOLLOW_UP_TEXT, type LeadLabel } from "./follow-up-templates";

export type FollowUpRules = {
  enabled: boolean;
  dry_run: boolean;
  a1_day: number;
  a2_enabled: boolean;
  a2_day: number;
  b1_day: number;
  b2_enabled: boolean;
  b2_day: number;
  image_path: string;
  message_a2: string;
  message_b2: string;
  template_a2: string;
  template_b2: string;
  window_start_hour: number;
  window_end_hour: number;
  message_a: string;
  message_b: string;
  template_a: string;
  template_b: string;
  enroll_after: string | null;
};
export type FollowUpItem = {
  id: string;
  opportunity_id: string;
  conversation_id: string;
  base_at: string;
  attempt: number;
  follow_up_type: "A" | "B";
  due_at: string;
  status: "planned" | "processing" | "simulated" | "sent" | "cancelled" | "blocked" | "failed";
  send_mode: "" | "template";
  template_name: string;
  body: string;
  image_path?: string;
  reason: string;
  tries: number;
  updated_at: string;
};
export type FollowUpEvent = { id: number; queue_id: string; event: string; detail: string; created_at: string };

export const FOLLOW_UP_STATUS: Record<FollowUpItem["status"], string> = {
  planned: "Programado",
  processing: "Procesando",
  simulated: "Simulado (no enviado)",
  sent: "Enviado",
  cancelled: "Cancelado",
  blocked: "Bloqueado",
  failed: "Error",
};
export const DEFAULT_RULES: FollowUpRules = {
  enabled: true,
  dry_run: true,
  a1_day: 3,
  a2_enabled: true,
  a2_day: 7,
  b1_day: 3,
  b2_enabled: false,
  b2_day: 7,
  image_path: "",
  message_a2: FOLLOW_UP_TEXT.A2,
  message_b2: FOLLOW_UP_TEXT.B2,
  template_a2: "",
  template_b2: "",
  window_start_hour: 9,
  window_end_hour: 19,
  message_a: FOLLOW_UP_TEXT.A,
  message_b: FOLLOW_UP_TEXT.B,
  template_a: "",
  template_b: "",
  enroll_after: null,
};
export class FollowUpsNotActivated extends Error {}
const db = supabase as any;
export type FollowUpClockRun = {
  started_at: string;
  finished_at: string | null;
  status: "running" | "ok" | "paused" | "blocked" | "error";
};
export async function loadFollowUpClock(): Promise<FollowUpClockRun | null> {
  const { data, error } = await db.from("crm_follow_up_clock_runs")
    .select("started_at,finished_at,status").order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("No se pudo consultar la última revisión automática.");
  return data as FollowUpClockRun | null;
}
const missing = (e: { code?: string } | null) =>
  ["42P01", "42883", "PGRST202", "PGRST205"].includes(e?.code ?? "");
const notActivated = () =>
  new FollowUpsNotActivated(
    "El seguimiento automático está preparado, pero falta aplicar su cambio de base de datos (0041). Nada se programa ni se envía.",
  );

export async function loadFollowUps() {
  const [rules, queue, events, selections] = await Promise.all([
    db.from("crm_follow_up_rules").select("*").maybeSingle(),
    db.from("crm_follow_up_queue").select("*").order("due_at", { ascending: false }).limit(300),
    db.from("crm_follow_up_events").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("crm_follow_up_selections").select("conversation_id"),
  ]);
  for (const r of [rules, queue, events, selections]) {
    if (missing(r.error)) throw notActivated();
    if (r.error) throw new Error("No se pudo cargar el seguimiento automático. Actualiza para reintentar.");
  }
  return {
    rules: { ...DEFAULT_RULES, ...(rules.data ?? {}) } as FollowUpRules,
    saved: !!rules.data,
    queue: (queue.data ?? []) as FollowUpItem[],
    events: (events.data ?? []) as FollowUpEvent[],
    selected: new Set<string>((selections.data ?? []).map((s: { conversation_id: string }) => s.conversation_id)),
  };
}

/** Guarda reglas. dry_run nunca se envía: la base lo mantiene obligatorio. */
export async function saveRules(rules: FollowUpRules): Promise<FollowUpRules> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Inicia sesión en Valverde.");
  const { dry_run: _ignored, enroll_after: _cutoff, ...editable } = rules;
  const { data, error } = await db
    .from("crm_follow_up_rules")
    .upsert({ owner_user_id: auth.user.id, ...editable }, { onConflict: "owner_user_id" })
    .select("*")
    .single();
  if (missing(error)) throw notActivated();
  if (error) throw new Error("No se pudieron guardar las reglas: " + (error.message ?? "revisa los valores."));
  return data as FollowUpRules;
}

export async function setSelected(conversationId: string, on: boolean) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Inicia sesión en Valverde.");
  const q = on
    ? db.from("crm_follow_up_selections").insert({ conversation_id: conversationId, owner_user_id: auth.user.id })
    : db.from("crm_follow_up_selections").delete().eq("conversation_id", conversationId);
  const { error } = await q;
  if (error && error.code !== "23505") throw new Error("No se pudo guardar la selección.");
}

export async function runNow(): Promise<Record<string, unknown>> {
  const { data, error } = await db.rpc("crm_follow_up_run_now");
  if (missing(error)) throw notActivated();
  if (error) throw new Error("No se pudo ejecutar la revisión de seguimientos.");
  return data ?? {};
}

export type LeadLabelRow = {
  conversation_id: string;
  auto_label: LeadLabel;
  manual_label: LeadLabel | null;
  reason: string;
  priority_at: string | null;
  follow_up_paused?: boolean;
};
export async function loadLabels(): Promise<Map<string, LeadLabelRow>> {
  const { data, error } = await db.from("crm_lead_labels").select("conversation_id,auto_label,manual_label,reason,priority_at,follow_up_paused");
  if (missing(error)) throw notActivated();
  if (error) throw new Error("No se pudieron cargar las etiquetas.");
  return new Map((data ?? []).map((r: LeadLabelRow) => [r.conversation_id, r]));
}
/** Corrección manual; null vuelve a la clasificación automática. */
export async function setManualLabel(conversationId: string, label: LeadLabel | null) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Inicia sesión en Valverde.");
  const { data: updated, error } = await db
    .from("crm_lead_labels")
    .update({ manual_label: label })
    .eq("conversation_id", conversationId)
    .select("conversation_id");
  if (missing(error)) throw notActivated();
  if (!error && (updated ?? []).length === 0) {
    const ins = await db
      .from("crm_lead_labels")
      .insert({ conversation_id: conversationId, owner_user_id: auth.user.id, manual_label: label });
    if (ins.error) throw new Error("No se pudo guardar la etiqueta.");
    return;
  }
  if (error) throw new Error("No se pudo guardar la etiqueta.");
}

export async function cancelItem(id: string) {
  const { error } = await db.rpc("crm_follow_up_cancel", { p_id: id });
  if (error) throw new Error("No se pudo cancelar el seguimiento.");
}

/** Pausa o reanuda el seguimiento automático solo para este contacto. */
export async function setContactPaused(conversationId: string, paused: boolean) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Inicia sesión en Valverde.");
  const { data: updated, error } = await db
    .from("crm_lead_labels")
    .update({ follow_up_paused: paused })
    .eq("conversation_id", conversationId)
    .select("conversation_id");
  if (missing(error)) throw notActivated();
  if (error) throw new Error("No se pudo guardar la pausa.");
  if ((updated ?? []).length === 0) {
    const ins = await db
      .from("crm_lead_labels")
      .insert({ conversation_id: conversationId, owner_user_id: auth.user.id, follow_up_paused: paused });
    if (ins.error) throw new Error("No se pudo guardar la pausa.");
  }
}

export const FOLLOW_UP_MEDIA_BUCKET = "crm-follow-up-media";
/** Sube la imagen del medallón a la carpeta privada de la propietaria y devuelve su ruta. */
export async function uploadFollowUpImage(file: File): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Inicia sesión en Valverde.");
  if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error("Meta solo acepta imágenes JPG o PNG.");
  if (file.size > 5 * 1024 * 1024) throw new Error("La imagen supera 5 MB.");
  const ext = file.type === "image/png" ? "png" : "jpg";
  const path = `${auth.user.id}/medallon-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(FOLLOW_UP_MEDIA_BUCKET).upload(path, file, { contentType: file.type });
  if (error) throw new Error("No se pudo subir la imagen. Intenta de nuevo.");
  return path;
}
export async function followUpImageUrl(path: string): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from(FOLLOW_UP_MEDIA_BUCKET).createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}

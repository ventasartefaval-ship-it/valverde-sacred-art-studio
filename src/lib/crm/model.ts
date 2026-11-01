export const CRM_STAGES = [
  "Consulta",
  "Interesado",
  "Cotización enviada",
  "Reserva con abono",
  "Venta confirmada",
  "No concretado",
] as const;
export type CrmStage = (typeof CRM_STAGES)[number];
export const CRM_SOURCES = [
  "Instagram",
  "Facebook",
  "WhatsApp",
  "Recomendación",
  "Exposición",
  "Otro",
] as const;
export const CRM_PRIORITIES = ["Alta", "Media", "Baja"] as const;
export const CRM_CHANNELS = ["WhatsApp", "Llamada", "Visita", "Correo", "Otro"] as const;
export type OpportunityDraft = {
  client_id: string | null;
  contact_name: string;
  phone: string;
  city: string;
  artwork: string;
  finish: string;
  amount: number | null;
  stage: CrmStage;
  source: (typeof CRM_SOURCES)[number];
  ad_name: string;
  priority: (typeof CRM_PRIORITIES)[number];
  next_follow_up: string | null;
  next_action: string;
  last_contact_on: string | null;
  deposit_amount: number;
  deposit_on: string | null;
  confirmation_note: string;
  closed_on: string | null;
  lost_reason: string;
  notes: string;
  archived: boolean;
};
export type Opportunity = OpportunityDraft & {
  id: string;
  version: number;
  created_at: string;
  updated_at: string;
};
export type CrmActivityInput = {
  channel: (typeof CRM_CHANNELS)[number];
  note: string;
  contacted_on: string;
};
export type CrmActivity = {
  id: string;
  opportunity_id: string;
  action: string;
  from_stage: CrmStage | null;
  to_stage: CrmStage;
  channel: string | null;
  note: string;
  contacted_on: string | null;
  created_at: string;
};
export type CrmSaveRequest = {
  id: string;
  request_id: string;
  expected_version: number | null;
  value: OpportunityDraft;
  activity: CrmActivityInput | null;
};
export interface CrmApi {
  load(): Promise<Opportunity[]>;
  history(id: string): Promise<CrmActivity[]>;
  save(request: CrmSaveRequest): Promise<Opportunity>;
}
export function ecuadorToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function validDate(value: string | null): boolean {
  if (value === null) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export function blankOpportunity(): OpportunityDraft {
  return {
    client_id: null,
    contact_name: "",
    phone: "",
    city: "",
    artwork: "",
    finish: "Por definir",
    amount: null,
    stage: "Consulta",
    source: "WhatsApp",
    ad_name: "",
    priority: "Media",
    next_follow_up: null,
    next_action: "",
    last_contact_on: null,
    deposit_amount: 0,
    deposit_on: null,
    confirmation_note: "",
    closed_on: null,
    lost_reason: "",
    notes: "",
    archived: false,
  };
}
export function isOpen(stage: CrmStage): boolean {
  return stage !== "Venta confirmada" && stage !== "No concretado";
}
const moneyValid = (value: number) =>
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 100000000 &&
  Math.abs(Math.round(value * 100) - value * 100) < 0.000001;
export function normalizeOpportunity(
  draft: OpportunityDraft,
  today = ecuadorToday(),
): OpportunityDraft {
  const value: OpportunityDraft = { ...draft };
  for (const key of [
    "contact_name",
    "phone",
    "city",
    "artwork",
    "finish",
    "ad_name",
    "next_action",
    "confirmation_note",
    "lost_reason",
    "notes",
  ] as const)
    value[key] = value[key].trim();
  if (!value.contact_name || !value.artwork)
    throw new Error("Indica el nombre del contacto y la obra de interés.");
  if (
    !CRM_STAGES.includes(value.stage) ||
    !CRM_SOURCES.includes(value.source) ||
    !CRM_PRIORITIES.includes(value.priority)
  )
    throw new Error("Revisa la etapa, el origen y la prioridad.");
  if (
    value.contact_name.length > 160 ||
    value.artwork.length > 240 ||
    value.notes.length > 12000 ||
    value.next_action.length > 1000 ||
    value.confirmation_note.length > 2000 ||
    value.lost_reason.length > 2000 ||
    value.phone.length > 40 ||
    value.city.length > 160 ||
    value.finish.length > 240 ||
    value.ad_name.length > 240
  )
    throw new Error("Hay un campo demasiado largo. Resume el texto antes de guardar.");
  if (value.amount !== null && !moneyValid(value.amount))
    throw new Error("El valor debe ser un importe válido con hasta dos decimales.");
  if (!moneyValid(value.deposit_amount)) throw new Error("Revisa el importe del anticipo.");
  for (const date of [
    value.next_follow_up,
    value.last_contact_on,
    value.deposit_on,
    value.closed_on,
  ])
    if (!validDate(date)) throw new Error("Revisa las fechas indicadas.");
  if (
    (value.last_contact_on && value.last_contact_on > today) ||
    (value.deposit_on && value.deposit_on > today) ||
    (value.closed_on && value.closed_on > today)
  )
    throw new Error("Un contacto, abono o cierre realizado no puede tener fecha futura.");
  if (
    value.deposit_amount > 0 &&
    (value.amount === null ||
      value.deposit_amount > value.amount ||
      !value.deposit_on ||
      !value.confirmation_note)
  )
    throw new Error(
      "Para referenciar un abono, indica el valor total, la fecha y su confirmación. El abono no puede superar el total.",
    );
  if (value.stage === "Reserva con abono" && value.deposit_amount <= 0)
    throw new Error("Una reserva con abono necesita un anticipo confirmado mayor que cero.");
  if (
    ["Cotización enviada", "Reserva con abono", "Venta confirmada"].includes(value.stage) &&
    (!value.amount || value.amount <= 0)
  )
    throw new Error("Indica un valor total mayor que cero para esta etapa.");
  if (value.stage === "Venta confirmada" && (!value.closed_on || !value.confirmation_note))
    throw new Error(
      "Para confirmar una venta, indica la fecha y cómo aceptó el cliente el pedido.",
    );
  if (value.stage !== "Venta confirmada") value.closed_on = null;
  if (value.stage === "No concretado" && !value.lost_reason)
    throw new Error("Indica por qué no se concretó esta oportunidad.");
  if (value.stage !== "No concretado") value.lost_reason = "";
  if (!value.archived && isOpen(value.stage) && (!value.next_action || !value.next_follow_up))
    throw new Error("Indica el próximo paso y su fecha para no perder el seguimiento.");
  if (value.deposit_amount === 0) value.deposit_on = null;
  if (value.phone && !/^[+\d\s().-]+$/.test(value.phone))
    throw new Error("Revisa el teléfono del contacto.");
  return value;
}
export function normalizeActivity(
  value: CrmActivityInput | null,
  today = ecuadorToday(),
): CrmActivityInput | null {
  if (!value || !value.note.trim()) return null;
  if (
    !CRM_CHANNELS.includes(value.channel) ||
    !validDate(value.contacted_on) ||
    value.contacted_on > today ||
    value.note.trim().length > 4000
  )
    throw new Error("Revisa la nota, el canal y la fecha del contacto.");
  return { ...value, note: value.note.trim() };
}
export function opportunityFromRow(row: Record<string, unknown>): Opportunity {
  return {
    ...row,
    amount: row["amount"] == null ? null : Number(row["amount"]),
    deposit_amount: Number(row["deposit_amount"] ?? 0),
    version: Number(row["version"]),
  } as Opportunity;
}
export function followUpState(
  opportunity: OpportunityDraft,
  today = ecuadorToday(),
): "Vencido" | "Hoy" | "Próximo" | "Sin fecha" | null {
  if (opportunity.archived || !isOpen(opportunity.stage)) return null;
  if (!opportunity.next_follow_up) return "Sin fecha";
  return opportunity.next_follow_up < today
    ? "Vencido"
    : opportunity.next_follow_up === today
      ? "Hoy"
      : "Próximo";
}
export function crmSummary(rows: Opportunity[], month = ecuadorToday().slice(0, 7)) {
  const active = rows.filter((x) => !x.archived);
  const open = active.filter((x) => isOpen(x.stage));
  // Archiving hides a card; it never erases the historical value of a closed sale.
  const won = rows.filter(
    (x) => x.stage === "Venta confirmada" && x.closed_on?.slice(0, 7) === month,
  );
  const total = (items: Opportunity[]) =>
    Math.round(items.reduce((sum, x) => sum + (x.amount ?? 0), 0) * 100) / 100;
  return {
    openCount: open.length,
    openValue: total(open),
    unpriced: open.filter((x) => x.amount === null).length,
    dueCount: open.filter((x) => ["Vencido", "Hoy"].includes(followUpState(x) ?? "")).length,
    wonCount: won.length,
    wonValue: total(won),
  };
}
export function whatsappContact(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (/^09\d{8}$/.test(digits)) digits = `593${digits.slice(1)}`;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}
export function followUpMessage(row: OpportunityDraft): string {
  return `Hola, ${row.contact_name}. Le escribo de Valverde Sacrum sobre ${row.artwork}. ¿Qué información le ayudaría para definir su pedido?`;
}

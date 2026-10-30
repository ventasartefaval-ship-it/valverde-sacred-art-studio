// Pure Notion mapping and sync decisions. No network, no secrets.
import { TASK_PRIORITIES, TASK_STATUSES, type TaskPriority, type TaskStatus } from "./notes-tasks";

/** Property names the chosen Notion database must contain. */
export const NOTION_PROPS = {
  title: "Nombre",
  kind: "Tipo",
  status: "Estado",
  priority: "Prioridad",
  due: "Fecha",
  project: "Proyecto",
  client: "Cliente",
  content: "Contenido",
  valverdeId: "Valverde ID",
} as const;

/** Exactly what is shared with Notion. Never attachments, photos or signed URLs. */
export type SyncFields = {
  kind?: "Pendiente" | "Lluvia de ideas";
  title: string;
  content: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  project_name: string;
  client_name: string;
};
export type PulledFields = Pick<SyncFields, "title" | "content" | "status" | "priority" | "due_date">;

export function syncHash(f: SyncFields): string {
  const fields = [f.title, f.content, f.status, f.priority, f.due_date ?? "", f.project_name, f.client_name];
  return JSON.stringify(f.kind === "Lluvia de ideas" ? [f.kind, ...fields] : fields);
}

export function richText(value: string) {
  if (value.length > 200_000 || new TextEncoder().encode(value).length > 300_000)
    throw new Error(
      "El texto es demasiado largo para sincronizarlo completo con Notion. Divide la nota; no se ha recortado ni enviado.",
    );
  const out: { type: "text"; text: { content: string } }[] = [];
  for (let i = 0; i < value.length;) {
    let end = Math.min(i + 2000, value.length);
    // Keep surrogate pairs together when splitting rich text chunks.
    if (end < value.length && /[\uD800-\uDBFF]/.test(value.charAt(end - 1))) end--;
    out.push({ type: "text", text: { content: value.slice(i, end) } });
    i = end;
  }
  if (out.length > 100)
    throw new Error("El texto supera el límite de Notion. Divide la nota; no se ha recortado ni enviado.");
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const plainText = (rt: any): string =>
  Array.isArray(rt) ? rt.map((r) => r?.plain_text ?? r?.text?.content ?? "").join("") : "";

export function toNotionProperties(f: SyncFields, noteId: string, statusType: "select" | "status") {
  for (const value of [f.title, f.content, f.project_name, f.client_name]) {
    if (
      /https?:\/\/\S*(?:\/storage\/v1\/object\/(?:sign|authenticated)\/|[?&](?:token|access_token|__lovable_token|X-Amz-Signature|X-Goog-Signature)=)/i.test(
        value,
      )
    )
      throw new Error(
        "La tarea contiene un enlace privado o firmado. Retíralo antes de compartir el texto con Notion; no se envió contenido.",
      );
  }
  const properties = {
    [NOTION_PROPS.title]: { title: richText(f.title) },
    [NOTION_PROPS.kind]: { select: { name: f.kind ?? "Pendiente" } },
    [NOTION_PROPS.status]: { [statusType]: f.kind === "Lluvia de ideas" ? null : { name: f.status } },
    [NOTION_PROPS.priority]: { select: f.kind === "Lluvia de ideas" ? null : { name: f.priority } },
    [NOTION_PROPS.due]: { date: f.kind !== "Lluvia de ideas" && f.due_date ? { start: f.due_date } : null },
    [NOTION_PROPS.project]: { rich_text: richText(f.project_name) },
    [NOTION_PROPS.client]: { rich_text: richText(f.client_name) },
    [NOTION_PROPS.content]: { rich_text: richText(f.content) },
    [NOTION_PROPS.valverdeId]: { rich_text: richText(noteId) },
  };
  if (new TextEncoder().encode(JSON.stringify(properties)).length > 450_000)
    throw new Error(
      "La tarea completa supera el tamaño admitido para Notion. Divide el texto; no se ha recortado ni enviado.",
    );
  return properties;
}

/** Reads a Notion page back. Invalid status/priority values are reported, never guessed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fromNotionPage(page: any) {
  const p = page?.properties ?? {};
  const statusName = p[NOTION_PROPS.status]?.select?.name ?? p[NOTION_PROPS.status]?.status?.name;
  const priorityName = p[NOTION_PROPS.priority]?.select?.name;
  const kind = p[NOTION_PROPS.kind]?.select?.name ?? "Pendiente";
  const idea = kind === "Lluvia de ideas";
  const warnings: string[] = [];
  if (!["Pendiente", "Lluvia de ideas"].includes(kind)) warnings.push("Tipo desconocido en Notion.");
  const status = idea
    ? "Pendiente"
    : (TASK_STATUSES as readonly string[]).includes(statusName)
      ? (statusName as TaskStatus)
      : null;
  if (!status) warnings.push(`Estado desconocido en Notion: «${statusName ?? "vacío"}»`);
  const priority = idea
    ? "Media"
    : (TASK_PRIORITIES as readonly string[]).includes(priorityName)
      ? (priorityName as TaskPriority)
      : null;
  if (!priority) warnings.push(`Prioridad desconocida en Notion: «${priorityName ?? "vacía"}»`);
  const start: unknown = p[NOTION_PROPS.due]?.date?.start;
  if (
    (start != null && (typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(start))) ||
    p[NOTION_PROPS.due]?.date?.end
  )
    warnings.push("La fecha de Notion incluye hora o rango. Usa una fecha simple antes de sincronizar.");
  return {
    kind: kind as "Pendiente" | "Lluvia de ideas",
    title: plainText(p[NOTION_PROPS.title]?.title),
    content: plainText(p[NOTION_PROPS.content]?.rich_text),
    status,
    priority,
    due_date: !idea && typeof start === "string" ? start.slice(0, 10) : null,
    valverdeId: plainText(p[NOTION_PROPS.valverdeId]?.rich_text),
    lastEdited: String(page?.last_edited_time ?? ""),
    url: String(page?.url ?? ""),
    removed: Boolean(page?.archived || page?.in_trash),
    warnings,
  };
}

/** Checks the target data source has every property with a usable type. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function validateSchema(properties: Record<string, any> | undefined) {
  const props = properties ?? {};
  const need: [string, string[]][] = [
    [NOTION_PROPS.title, ["title"]],
    [NOTION_PROPS.kind, ["select"]],
    [NOTION_PROPS.status, ["select", "status"]],
    [NOTION_PROPS.priority, ["select"]],
    [NOTION_PROPS.due, ["date"]],
    [NOTION_PROPS.project, ["rich_text"]],
    [NOTION_PROPS.client, ["rich_text"]],
    [NOTION_PROPS.content, ["rich_text"]],
    [NOTION_PROPS.valverdeId, ["rich_text"]],
  ];
  const missing = need
    .filter(([name, types]) => !types.includes(props[name]?.type))
    .map(([name, types]) => `${name} (${types.join(" o ")})`);
  const statusType: "select" | "status" = props[NOTION_PROPS.status]?.type === "status" ? "status" : "select";
  return { ok: missing.length === 0, missing, statusType };
}

export type SyncDecision = "push" | "pull" | "conflict" | "none";
/** Never overwrites both sides silently: changes on both sides are a conflict. */
export function decideSync(a: {
  localHash: string;
  syncedHash: string | null;
  remoteEdited: string;
  storedRemoteEdited: string | null;
}): SyncDecision {
  const local = a.localHash !== a.syncedHash;
  const remote =
    !!a.storedRemoteEdited && new Date(a.remoteEdited).getTime() !== new Date(a.storedRemoteEdited).getTime();
  if (local && remote) return "conflict";
  if (local) return "push";
  if (remote) return "pull";
  return "none";
}

/** Accepts a Notion database URL or id and returns the 32-hex id, or null. */
export function parseNotionId(input: string): string | null {
  const m = input.replace(/-/g, "").match(/([0-9a-f]{32})(?![0-9a-f])/i);
  return m?.[1]?.toLowerCase() ?? null;
}

/** Honest user-facing message for a Notion/gateway failure. */
export function notionErrorMessage(status: number, retryAfter?: string | null): string {
  if (status === 401) return "Notion rechazó la autorización. Vuelve a conectar Notion en Conectores.";
  if (status === 403)
    return "Notion no permite este acceso. Comprueba que la base sigue compartida con la integración.";
  if (status === 404) return "Notion no encuentra la base o la página. Puede que se haya dejado de compartir.";
  if (status === 409) return "Notion informó un conflicto de edición. Actualiza y vuelve a intentar.";
  if (status === 429)
    return `Notion limitó las solicitudes. Espera ${retryAfter ? `${retryAfter} s` : "un momento"} y vuelve a intentar.`;
  if (status >= 500) return "Notion no respondió correctamente. Vuelve a intentar más tarde.";
  return `Notion devolvió un error (${status}). No se sincronizó.`;
}

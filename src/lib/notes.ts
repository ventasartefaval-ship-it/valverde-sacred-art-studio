import { supabase } from "@/integrations/supabase/client";
import type { TaskStatus, TaskPriority } from "./notes-tasks";
export type NoteKind = "Nota" | "Pendiente" | "Lluvia de ideas";
export type NoteDraft = {
  title: string;
  content: string;
  kind: NoteKind;
  due_date: string | null;
  completed: boolean;
  archived: boolean;
  status?: TaskStatus;
  priority?: TaskPriority;
  project_id?: string | null;
  client_id?: string | null;
};
export type Note = NoteDraft & { id: string; updated_at: string; deleted_at: string | null };
export const blankNote = (): NoteDraft => ({
  title: "",
  content: "",
  kind: "Nota",
  due_date: null,
  completed: false,
  archived: false,
  status: "Pendiente",
  priority: "Media",
  project_id: null,
  client_id: null,
});
// Independiente de los módulos operativos y del conocimiento validado.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (supabase as any).from("work_notes");
let trackingAvailable = false;
export const isTaskTrackingAvailable = () => trackingAvailable;
const originalColumns = "id,title,content,kind,due_date,completed,archived,updated_at,deleted_at";
const taskColumns = "status,priority,project_id,client_id";
const missingColumn = (error: { code?: string } | null | undefined) =>
  error?.code === "42703" || error?.code === "PGRST204";
function normalizeNote(row: Note): Note {
  return {
    ...row,
    deleted_at: row.deleted_at ?? null,
    status: row.kind === "Pendiente" ? (row.status ?? (row.completed ? "Completado" : "Pendiente")) : "Pendiente",
    priority: row.priority ?? "Media",
    project_id: row.project_id ?? null,
    client_id: row.client_id ?? null,
  };
}
export async function loadNotes(): Promise<Note[]> {
  trackingAvailable = false;
  const { data, error } = await table()
    .select(`${originalColumns},${taskColumns}`)
    .order("updated_at", { ascending: false });
  if (!error) {
    trackingAvailable = true;
    return (data ?? []).map(normalizeNote);
  }
  // Keep existing notes usable during the additive migration rollout.
  if (missingColumn(error)) {
    const withTrash = await table().select(originalColumns).order("updated_at", { ascending: false });
    if (!withTrash.error) return (withTrash.data ?? []).map(normalizeNote);
    if (!missingColumn(withTrash.error)) throw new Error("No se pudieron cargar las notas. Intente actualizar.");
    const legacy = await table()
      .select("id,title,content,kind,due_date,completed,archived,updated_at")
      .order("updated_at", { ascending: false });
    if (!legacy.error) return (legacy.data ?? []).map(normalizeNote);
  }
  if (error) throw new Error("No se pudieron cargar las notas. Intente actualizar.");
  return data;
}
export async function saveNote(draft: NoteDraft, previous?: Note): Promise<void> {
  if (!["Nota", "Pendiente", "Lluvia de ideas"].includes(draft.kind)) throw new Error("Tipo de apunte no válido.");
  if (!draft.title.trim()) throw new Error("Escriba un título.");
  if (previous?.deleted_at) throw new Error("Restaura la nota de la papelera antes de editarla.");
  const oldStatus = previous?.status ?? (previous?.completed ? "Completado" : "Pendiente");
  const status =
    draft.kind !== "Pendiente"
      ? "Pendiente"
      : draft.status && draft.status !== oldStatus
        ? draft.status
        : draft.completed
          ? "Completado"
          : oldStatus === "Completado"
            ? "Pendiente"
            : (draft.status ?? "Pendiente");
  const priority = draft.priority ?? "Media";
  if (!["Pendiente", "En proceso", "Completado"].includes(status) || !["Alta", "Media", "Baja"].includes(priority))
    throw new Error("Estado o prioridad no válidos.");
  const changedTracking = status === "En proceso" || priority !== "Media" || !!draft.project_id || !!draft.client_id;
  if (!trackingAvailable && changedTracking)
    throw new Error(
      "Falta activar la actualización de seguimiento. Conserva el texto; no se guardaron los cambios nuevos.",
    );
  const value = {
    title: draft.title.trim(),
    content: draft.content,
    kind: draft.kind,
    due_date: draft.kind === "Pendiente" ? draft.due_date : null,
    completed: draft.kind === "Pendiente" && status === "Completado",
    archived: draft.archived,
    ...(trackingAvailable
      ? { status, priority, project_id: draft.project_id ?? null, client_id: draft.client_id ?? null }
      : {}),
  };
  const query = previous
    ? table().update(value).eq("id", previous.id).eq("updated_at", previous.updated_at)
    : table().insert(value);
  const { data, error } = await query.select("id").single();
  if (error || !data)
    throw new Error(
      "No se pudo guardar. Actualice las notas y vuelva a intentar; la nota pudo cambiar en otro dispositivo.",
    );
}
/**
 * Idempotent create used by Valverde IA: the caller keeps the same id across retries,
 * so a repeated send after an uncertain network response never makes a second note.
 * Resolves only with the row read back from the database.
 */
export async function createNoteOnce(
  id: string,
  draft: Pick<NoteDraft, "title" | "content" | "kind">,
  ownerUserId?: string,
): Promise<{ id: string; title: string; content: string; kind: string }> {
  const title = draft.title.trim();
  if (!title || !draft.content.trim()) throw new Error("Indique el contenido de la nota.");
  const cols = "id,title,content,kind";
  const matches = (row: { id?: unknown; title?: unknown; content?: unknown; kind?: unknown } | null) =>
    row?.id === id && row.title === title && row.content === draft.content && row.kind === draft.kind;
  try {
    const { data, error } = await table()
      .insert({
        id,
        title,
        content: draft.content,
        kind: draft.kind,
        due_date: null,
        completed: false,
        archived: false,
        ...(ownerUserId ? { owner_user_id: ownerUserId } : {}),
      })
      .select(cols)
      .single();
    if (!error && matches(data)) return data;
  } catch {
    // The server may have committed before the network response was lost.
    // Read this exact request back; never create a second identifier here.
  }
  try {
    const { data, error } = await table().select(cols).eq("id", id).maybeSingle();
    if (!error && matches(data)) return data;
  } catch {
    // An unavailable verification is not evidence of a successful save.
  }
  throw new Error("No se pudo confirmar que la nota quedó guardada.");
}

/** Moving to trash and restoring never remove the row or touch other fields. */
export async function setNoteTrashed(note: Note, trashed: boolean): Promise<void> {
  const { data, error } = await table()
    .update({ deleted_at: trashed ? new Date().toISOString() : null })
    .eq("id", note.id)
    .eq("updated_at", note.updated_at)
    .select("id,deleted_at")
    .single();
  if (error || data?.id !== note.id || Boolean(data.deleted_at) !== trashed) {
    if (error?.code === "42703" || error?.code === "PGRST204")
      throw new Error(
        "La papelera aún no está disponible. Falta aplicar la actualización de notas; no se eliminó nada.",
      );
    throw new Error("No se pudo confirmar el cambio. Actualiza las notas antes de volver a intentar.");
  }
}

import { supabase } from "@/integrations/supabase/client";
export type NoteDraft = {
  title: string;
  content: string;
  kind: "Nota" | "Pendiente";
  due_date: string | null;
  completed: boolean;
  archived: boolean;
};
export type Note = NoteDraft & { id: string; updated_at: string; deleted_at: string | null };
export const blankNote = (): NoteDraft => ({
  title: "",
  content: "",
  kind: "Nota",
  due_date: null,
  completed: false,
  archived: false,
});
// Independiente de los módulos operativos y del conocimiento validado.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (supabase as any).from("work_notes");
const noteColumns = "id,title,content,kind,due_date,completed,archived,updated_at,deleted_at";
export async function loadNotes(includeTrash = false): Promise<Note[]> {
  let query = table().select(noteColumns).order("updated_at", { ascending: false });
  query = includeTrash ? query.not("deleted_at", "is", null) : query.is("deleted_at", null);
  const { data, error } = await query;
  if (error) throw new Error("No se pudieron cargar las notas. Intente actualizar.");
  return data;
}
export async function saveNote(draft: NoteDraft, previous?: Note): Promise<void> {
  if (!draft.title.trim()) throw new Error("Escriba un título.");
  const value = {
    title: draft.title.trim(),
    content: draft.content,
    kind: draft.kind,
    due_date: draft.kind === "Pendiente" ? draft.due_date : null,
    completed: draft.kind === "Pendiente" && draft.completed,
    archived: draft.archived,
  };
  const query = previous
    ? table().update(value).eq("id", previous.id).eq("updated_at", previous.updated_at).is("deleted_at", null)
    : table().insert(value);
  const { data, error } = await query.select("id").single();
  if (error || !data)
    throw new Error(
      "No se pudo guardar. Actualice las notas y vuelva a intentar; la nota pudo cambiar en otro dispositivo.",
    );
}
export async function moveNoteToTrash(note: Note): Promise<void> {
  const { data, error } = await table()
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", note.id)
    .eq("updated_at", note.updated_at)
    .is("deleted_at", null)
    .select("id")
    .single();
  if (error || data?.id !== note.id)
    throw new Error("No se pudo confirmar que la nota quedó en la papelera. Actualice e intente de nuevo.");
}
export async function restoreNote(note: Note): Promise<void> {
  const { data, error } = await table()
    .update({ deleted_at: null })
    .eq("id", note.id)
    .eq("deleted_at", note.deleted_at)
    .not("deleted_at", "is", null)
    .select("id")
    .single();
  if (error || data?.id !== note.id)
    throw new Error("No se pudo confirmar que la nota fue restaurada. Actualice e intente de nuevo.");
}
/**
 * Idempotent create used by Valverde IA: the caller keeps the same id across retries,
 * so a repeated send after an uncertain network response never makes a second note.
 * Resolves only with the row read back from the database.
 */
export async function createNoteOnce(
  id: string,
  draft: Pick<NoteDraft, "title" | "content" | "kind">,
): Promise<{ id: string; title: string; content: string; kind: string }> {
  const cols = "id,title,content,kind";
  const insert = await table()
    .insert({
      id,
      title: draft.title.trim(),
      content: draft.content,
      kind: draft.kind,
      due_date: null,
      completed: false,
      archived: false,
    })
    .select(cols)
    .single();
  if (!insert.error && insert.data?.id === id) return insert.data;
  const { data } = await table().select(cols).eq("id", id).maybeSingle();
  if (data?.id === id) return data;
  throw new Error("No se pudo confirmar que la nota quedó guardada.");
}

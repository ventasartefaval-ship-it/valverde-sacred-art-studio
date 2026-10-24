import { supabase } from "@/integrations/supabase/client";
export type NoteDraft = {
  title: string;
  content: string;
  kind: "Nota" | "Pendiente";
  due_date: string | null;
  completed: boolean;
  archived: boolean;
};
export type Note = NoteDraft & { id: string; updated_at: string };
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
export async function loadNotes(): Promise<Note[]> {
  const { data, error } = await table()
    .select("id,title,content,kind,due_date,completed,archived,updated_at")
    .order("updated_at", { ascending: false });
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

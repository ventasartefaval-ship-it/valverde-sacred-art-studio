import { supabase } from "@/integrations/supabase/client";
import { preparePhoto } from "@/lib/photos/image";
import { verifyNoteAttachment, type NoteAttachment } from "./notes-attachments-model";
const table = () => (supabase as any).from("work_note_attachments");
const bucket = () => supabase.storage.from("work-note-attachments");
const columns = "id,note_id,path,original_name,mime_type,size_bytes,content_hash,created_at";
export async function loadNoteAttachments(noteId: string): Promise<NoteAttachment[]> {
  const { data, error } = await table().select(columns).eq("note_id", noteId).order("created_at");
  if (error) throw new Error(
    error.code === "42P01" || error.code === "PGRST205"
      ? "Los adjuntos aún no están disponibles. Falta aplicar la actualización privada de notas."
      : "No se pudieron cargar los adjuntos. Actualiza e intenta de nuevo.",
  );
  const rows = data as NoteAttachment[];
  const images = rows.filter((r) => r.mime_type.startsWith("image/"));
  if (!images.length) return rows;
  const { data: urls, error: signError } = await bucket().createSignedUrls(
    images.map((r) => r.path),
    3600,
  );
  if (signError)
    throw new Error("No se pudieron abrir las fotos privadas. Actualiza los adjuntos.");
  return rows.map((row) => ({
    ...row,
    url: urls?.find((url) => url.path === row.path)?.signedUrl || "",
  }));
}
export async function uploadNoteAttachment(noteId: string, file: File): Promise<void> {
  const format = await verifyNoteAttachment(file);
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Inicia sesión para adjuntar archivos.");
  const body = format.photo
    ? await preparePhoto(new File([file], file.name, { type: format.mime }))
    : file;
  const mime = format.photo ? "image/jpeg" : format.mime;
  const extension = format.photo ? "jpg" : format.extension;
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", await body.arrayBuffer())),
  )
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
  const path = `${user.id}/${noteId}/${hash}.${extension}`;
  const existing = async () =>
    table()
      .select(columns)
      .eq("owner_user_id", user.id)
      .eq("note_id", noteId)
      .eq("content_hash", hash)
      .maybeSingle();
  const before = await existing();
  if (before.error) throw new Error("No se pudo comprobar si el archivo ya está adjunto.");
  if (before.data) return;
  try {
    const { error: uploadError } = await bucket().upload(path, body, {
      contentType: mime,
      upsert: false,
    });
    if (uploadError && String((uploadError as any).statusCode) !== "409") {
      throw new Error("No se pudo subir el archivo.");
    }
    const { data, error } = await table()
      .insert({
        owner_user_id: user.id,
        note_id: noteId,
        path,
        original_name: file.name,
        mime_type: mime,
        size_bytes: body.size,
        content_hash: hash,
      })
      .select(columns)
      .single();
    if (!error && data?.note_id === noteId && data.path === path && data.content_hash === hash)
      return;
  } catch {
    // An uncertain response is checked by content; retrying cannot create another blob.
  }
  const after = await existing();
  if (!after.error && after.data?.path === path) return;
  // Never purge a blob after an uncertain save; it may belong to a committed attachment.
  throw new Error(
    "No se pudo confirmar el adjunto. Conserva tu archivo y actualiza antes de reintentar.",
  );
}
export async function noteAttachmentUrl(file: NoteAttachment): Promise<string> {
  const { data, error } = await bucket().createSignedUrl(file.path, 300, {
    download: file.original_name,
  });
  if (error || !data?.signedUrl)
    throw new Error("No se pudo abrir el archivo privado. Actualiza y vuelve a intentar.");
  return data.signedUrl;
}

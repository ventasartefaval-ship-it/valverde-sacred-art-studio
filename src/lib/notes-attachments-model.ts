export const NOTE_FILE_LIMIT = 20 * 1024 * 1024;
export const NOTE_FILE_ACCEPT =
  ".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv";
const formats: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  csv: "text/csv",
};
export function noteAttachmentFormat(file: Pick<File, "name" | "size" | "type">) {
  const extension = file.name.split(".").at(-1)?.toLowerCase() || "";
  const mime = formats[extension];
  if (
    !mime ||
    file.size <= 0 ||
    file.size > NOTE_FILE_LIMIT ||
    (file.type && file.type !== "application/octet-stream" && file.type.toLowerCase() !== mime)
  ) {
    throw new Error("Usa fotos, PDF, Word, Excel, TXT o CSV de hasta 20 MB por archivo.");
  }
  return { extension, mime, photo: mime.startsWith("image/") };
}
export async function verifyNoteAttachment(file: File) {
  const format = noteAttachmentFormat(file);
  if (format.photo) return format; // preparePhoto decodes and re-encodes the pixels.
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const prefix = new TextDecoder().decode(bytes);
  const valid =
    format.extension === "pdf"
      ? prefix.startsWith("%PDF-")
      : ["docx", "xlsx"].includes(format.extension)
        ? bytes[0] === 0x50 && bytes[1] === 0x4b
        : ["doc", "xls"].includes(format.extension)
          ? bytes[0] === 0xd0 && bytes[1] === 0xcf
          : !bytes.includes(0);
  if (!valid) throw new Error("El contenido del archivo no coincide con su extensión.");
  return format;
}
export interface NoteAttachment {
  id: string;
  note_id: string;
  path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  content_hash: string;
  created_at: string;
  url?: string;
}

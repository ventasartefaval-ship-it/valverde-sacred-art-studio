import { supabase } from "@/integrations/supabase/client";
import {
  documentDraftSchema,
  documentMime,
  verifyDocumentFile,
  enforcePrivacy,
  type DocumentDraft,
  type DocumentRecord,
  type Dossier,
} from "./model";
const db = supabase as any;
const bucket = () => supabase.storage.from("sacrum-documents");
async function readAll(table: string) {
  const rows: any[] = [];
  for (let page = 0; ; page++) {
    let query = db
      .from(table)
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .range(page * 200, page * 200 + 199);
    if (table === "documents") query = query.is("deleted_at", null);
    const { data, error } = await query;
    if (error)
      throw new Error(
        "El archivo documental no está disponible. Compruebe la conexión y que la migración 0015 esté autorizada y aplicada.",
      );
    rows.push(...data);
    if (data.length < 200) return rows;
  }
}
export async function loadArchive(): Promise<{ documents: DocumentRecord[]; dossiers: Dossier[] }> {
  const [documents, dossiers] = await Promise.all([
    readAll("documents"),
    readAll("document_dossiers"),
  ]);
  return {
    documents: documents.map((d) => ({
      ...d,
      amount: d.amount == null ? null : Number(d.amount),
      document_date: d.document_date || "",
      client_id: d.client_id || "",
      project_id: d.project_id || "",
      supplier_id: d.supplier_id || "",
      dossier_id: d.dossier_id || "",
    })),
    dossiers,
  };
}
const nullable = (s: string) => s || null;
function draftRow(draft: DocumentDraft) {
  const d = enforcePrivacy(documentDraftSchema.parse(draft));
  return {
    ...d,
    document_date: nullable(d.document_date),
    client_id: nullable(d.client_id),
    project_id: nullable(d.project_id),
    supplier_id: nullable(d.supplier_id),
    dossier_id: nullable(d.dossier_id),
  };
}
export async function saveDocument(
  draft: DocumentDraft,
  file: File | null,
  existing?: DocumentRecord,
) {
  const row = draftRow(draft);
  if (existing) {
    const { data, error } = await db
      .from("documents")
      .update(row)
      .eq("id", existing.id)
      .eq("updated_at", existing.updated_at)
      .is("deleted_at", null)
      .select("id")
      .single();
    if (error || !data)
      throw new Error("El documento cambió o no pudo guardarse. Actualice antes de reintentar.");
    return;
  }
  if (!file && draft.document_type !== "Factura (referencia)")
    throw new Error("Seleccione el archivo.");
  if (file?.name.toLowerCase().endsWith(".xml") && draft.document_type !== "Factura (referencia)")
    throw new Error("XML solo se admite como referencia de factura.");
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Inicie sesión para guardar documentos.");
  let path: string | null = null;
  let mime = "";
  if (file) {
    await verifyDocumentFile(file);
    mime = documentMime(file);
    path = `${user.id}/${crypto.randomUUID()}.${file.name.split(".").pop()!.toLowerCase()}`;
    const { error } = await bucket().upload(path, file, { contentType: mime, upsert: false });
    if (error)
      throw new Error(
        "No se pudo subir el documento. Compruebe la conexión y la configuración del archivo.",
      );
  }
  const { error } = await db.from("documents").insert({
    ...row,
    path,
    original_name: file?.name || "",
    mime_type: mime,
    size_bytes: file?.size || 0,
  });
  if (error) {
    if (path) await bucket().remove([path]);
    throw new Error("No se pudo guardar la ficha. Revise sus vínculos y vuelva a intentar.");
  }
}
export async function createDossier(draft: Omit<Dossier, "id">) {
  const privacy = [
    "Personal / Trabajadores",
    "Taller / Empresa",
    "Documentos legales y tributarios",
  ].includes(draft.category)
    ? "Privado"
    : draft.privacy;
  const { data, error } = await db
    .from("document_dossiers")
    .insert({ ...draft, privacy })
    .select("*")
    .single();
  if (error) throw new Error("No se pudo crear el expediente.");
  return data as Dossier;
}
export async function documentUrl(d: DocumentRecord) {
  if (!d.path) throw new Error("Esta referencia no tiene archivo adjunto.");
  const { data, error } = await bucket().createSignedUrl(d.path, 300, {
    download: d.original_name,
  });
  if (error || !data) throw new Error("No se pudo abrir el archivo privado.");
  return data.signedUrl;
}
export async function archiveDocument(d: DocumentRecord) {
  const { data, error } = await db
    .from("documents")
    .update({ deleted_at: new Date().toISOString(), use_in_ai: false })
    .is("deleted_at", null)
    .eq("id", d.id)
    .eq("updated_at", d.updated_at)
    .select("id")
    .single();
  if (error || !data) throw new Error("El documento cambió; actualice antes de archivarlo.");
}

/** Reads the original for this conversation only. Never indexes extracted text. */
export async function readDocumentAuxiliary(d: DocumentRecord, signal: AbortSignal) {
  if (!d.path || !d.use_in_ai) return "";
  const { data, error } = await bucket().download(d.path);
  if (error || !data) throw new Error("No se pudo leer el original.");
  if (signal.aborted) return "";
  const { extractDocument } = await import("./extract");
  const result = await extractDocument(
    new File([data], d.original_name, { type: d.mime_type }),
    () => {},
    signal,
  );
  return result.text;
}

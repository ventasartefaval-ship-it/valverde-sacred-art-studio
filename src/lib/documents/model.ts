import { z } from "zod";
export const DOCUMENT_CATEGORIES = [
  "Cotizaciones",
  "Proyectos y obras",
  "Contratos privados",
  "Contratación pública / Estado",
  "Taller / Empresa",
  "Documentos legales y tributarios",
  "Personal / Trabajadores",
  "Proveedores",
  "Clientes",
  "Certificados",
  "Manuales y procesos",
  "Biblioteca IA / Cerebro Valverde",
  "Otros",
] as const;
export const DOCUMENT_TYPES = [
  "Sin clasificar",
  "Cotización",
  "Contrato",
  "Adjudicación",
  "Orden de trabajo",
  "Acta",
  "Acta de entrega-recepción",
  "Informe",
  "Garantía",
  "Comprobante",
  "Comunicación",
  "Cédula",
  "RUC",
  "Documento bancario",
  "Documento laboral",
  "Certificado",
  "Manual / proceso",
  "Factura (referencia)",
  "Otro",
] as const;
export const DETAIL_FIELDS = {
  client_name: "Cliente detectado",
  project_name: "Proyecto / obra detectado",
  person_name: "Persona",
  supplier_name: "Proveedor detectado",
  number: "Número de documento / cotización / factura",
  description: "Descripción / objeto",
  payment_terms: "Forma de pago",
  delivery_term: "Plazo de entrega / ejecución",
  work_type: "Tipo de obra",
  contract_date: "Fecha del contrato",
  contract_amount: "Monto del contrato",
  institution: "Institución contratante",
  process_code: "Código del proceso",
  contract_number: "Número de contrato",
  status: "Estado",
  responsible: "Responsable",
} as const;
export const metadataSchema = z.object(
  Object.fromEntries(
    Object.keys(DETAIL_FIELDS).map((k) => [k, z.string().max(5000).default("")]),
  ) as Record<keyof typeof DETAIL_FIELDS, z.ZodDefault<z.ZodString>>,
);
export type DocumentMetadata = z.infer<typeof metadataSchema>;
export const documentDraftSchema = z.object({
  title: z.string().trim().min(1, "Indique el título").max(250),
  category: z.enum(DOCUMENT_CATEGORIES),
  document_type: z.enum(DOCUMENT_TYPES),
  document_date: z
    .string()
    .refine(
      (s) =>
        !s ||
        (/^\d{4}-\d{2}-\d{2}$/.test(s) &&
          !Number.isNaN(Date.parse(s)) &&
          new Date(s).toISOString().slice(0, 10) === s),
      "Fecha inválida",
    ),
  amount: z.preprocess((v) => v === "" || v === undefined ? null : v, z.number().finite().nonnegative().nullable()),
  client_id: z.string(),
  project_id: z.string(),
  supplier_id: z.string(),
  person_name: z.string().max(250),
  dossier_id: z.string(),
  privacy: z.enum(["Normal", "Privado"]),
  use_in_ai: z.boolean(),
  metadata: metadataSchema,
});
export type DocumentDraft = z.infer<typeof documentDraftSchema>;
export interface DocumentRecord extends DocumentDraft {
  id: string;
  path: string | null;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  updated_at: string;
  created_at: string;
}
export interface Dossier {
  id: string;
  title: string;
  category: (typeof DOCUMENT_CATEGORIES)[number];
  person_name: string;
  client_id: string | null;
  project_id: string | null;
  supplier_id: string | null;
  metadata: DocumentMetadata;
  privacy: "Normal" | "Privado";
}
export const blankMetadata = () => metadataSchema.parse({});
export const blankDocument = (): DocumentDraft => ({
  title: "",
  category: "Otros",
  document_type: "Sin clasificar",
  document_date: "",
  amount: null,
  client_id: "",
  project_id: "",
  supplier_id: "",
  person_name: "",
  dossier_id: "",
  privacy: "Normal",
  use_in_ai: true,
  metadata: blankMetadata(),
});
export function isSensitive(d: Pick<DocumentDraft, "category" | "document_type">) {
  return (
    ["Personal / Trabajadores", "Taller / Empresa", "Documentos legales y tributarios"].includes(
      d.category,
    ) || ["Cédula", "RUC", "Documento bancario", "Documento laboral"].includes(d.document_type)
  );
}
export function enforcePrivacy(d: DocumentDraft): DocumentDraft {
  const privacy = isSensitive(d) ? "Privado" : d.privacy;
  return { ...d, privacy, use_in_ai: privacy === "Privado" ? false : d.use_in_ai };
}
export const DOCUMENT_ACCEPT = ".pdf,.docx,.doc,.jpg,.jpeg,.png,.webp,.xml";
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
const mimes: Record<string, string[]> = {
  pdf: ["application/pdf"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  doc: ["application/msword"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  xml: ["application/xml", "text/xml"],
};
export function documentMime(file: Pick<File, "name" | "type" | "size">): string {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  const allowed = mimes[ext];
  if (
    !allowed ||
    !file.size ||
    file.size > MAX_DOCUMENT_BYTES ||
    (file.type && file.type !== "application/octet-stream" && !allowed.includes(file.type))
  )
    throw new Error("Use PDF, Word, JPG, PNG, WebP o XML de hasta 20 MB.");
  return allowed[0]!;
}
export const normalizeDocumentText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export function matchesDocumentSearch(
  d: DocumentRecord,
  question: string,
  relatedNames: string = "",
): boolean {
  const corpus = normalizeDocumentText(
    [
      d.title,
      d.original_name,
      d.category,
      d.document_type,
      d.person_name,
      ...Object.values(d.metadata),
      relatedNames,
    ].join(" "),
  );
  const stop = new Set([
    "de",
    "del",
    "la",
    "el",
    "los",
    "las",
    "con",
    "en",
    "un",
    "una",
    "documento",
    "documentos",
    "busca",
    "buscar",
    "muestrame",
    "quiero",
  ]);
  return (normalizeDocumentText(question).match(/[a-z0-9]+/g) || [])
    .filter((t) => !stop.has(t))
    .every((t) => corpus.includes(t) || corpus.includes(t.replace(/s$/, "")));
}
/** Reserved metadata for a future, explicitly enabled indexing job. Never performs network calls. */
export function indexableAttributes(d: DocumentRecord) {
  if (d.privacy === "Privado" || !d.use_in_ai || isSensitive(d)) return null;
  return {
    document_id: d.id,
    category: d.category,
    document_type: d.document_type,
    project_id: d.project_id,
    client_id: d.client_id,
    person: d.person_name,
    work_type: d.metadata.work_type,
    date: d.document_date,
  };
}
export async function verifyDocumentFile(file: File): Promise<void> {
  const mime = documentMime(file);
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const prefix = new TextDecoder().decode(bytes);
  const ext = file.name.split(".").pop()!.toLowerCase();
  const valid =
    ext === "pdf"
      ? prefix.startsWith("%PDF-")
      : ext === "docx"
        ? bytes[0] === 0x50 && bytes[1] === 0x4b
        : ext === "doc"
          ? bytes[0] === 0xd0 && bytes[1] === 0xcf
          : ext === "png"
            ? bytes[0] === 0x89 && prefix.slice(1, 4) === "PNG"
            : ext === "webp"
              ? prefix.startsWith("RIFF") && prefix.slice(8, 12) === "WEBP"
              : mime === "image/jpeg"
                ? bytes[0] === 0xff && bytes[1] === 0xd8
                : true;
  if (!valid) throw new Error("El contenido del archivo no coincide con su extensión.");
  if (ext === "xml") {
    const xml = await file.text();
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("XML con entidades externas no admitido.");
  }
}

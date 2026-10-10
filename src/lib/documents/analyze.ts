import type { StoreData } from "../supabase-repo";
import {
  blankDocument,
  enforcePrivacy,
  isSensitive,
  normalizeDocumentText as n,
  type DocumentDraft,
} from "./model";
export interface DocumentSuggestions {
  draft: DocumentDraft;
  clientIds: string[];
  projectIds: string[];
  supplierIds: string[];
  people: string[];
  warnings: string[];
}
function line(text: string, labels: string) {
  return (
    text.match(new RegExp(`(?:^|\\n)\\s*(?:${labels})\\s*[:：]\\s*([^\\n]+)`, "i"))?.[1]?.trim() ||
    ""
  );
}
export function parseDocumentAmount(s: string): number | null {
  let v = s.replace(/USD|US\$|\$/gi, "").trim();
  if (!/^[\d.,\s]+$/.test(v)) return null;
  v = v.replace(/\s/g, "");
  if (v.includes(",") && v.includes(".")) {
    const decimal = v.lastIndexOf(",") > v.lastIndexOf(".") ? "," : ".";
    v = v
      .split(decimal === "." ? "," : ".")
      .join("")
      .replace(decimal, ".");
  } else if (/[.,]\d{3}$/.test(v)) v = v.replace(/[.,]/g, "");
  else v = v.replace(",", ".");
  const value = Number(v);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
export function analyzeDocumentText(
  text: string,
  filename: string,
  data: Pick<StoreData, "clients" | "projects" | "suppliers" | "laborEntries">,
): DocumentSuggestions {
  const d = blankDocument();
  d.title = filename.replace(/\.[^.]+$/, "");
  const source = n(text + "\n" + filename);
  const warnings: string[] = [];
  if (/cedula|identidad/.test(source)) {
    d.document_type = "Cédula";
    d.category = "Personal / Trabajadores";
  } else if (/\bruc\b/.test(source)) {
    d.document_type = "RUC";
    d.category = "Taller / Empresa";
  } else if (/cuenta bancaria|datos bancarios|certificado bancario/.test(source)) {
    d.document_type = "Documento bancario";
    d.category = "Documentos legales y tributarios";
  } else if (/contrato laboral|contrato de trabajo|datos laborales/.test(source)) {
    d.document_type = "Documento laboral";
    d.category = "Personal / Trabajadores";
  } else if (/cotizaci[oó]n|cotizacion|presupuesto/.test(source)) {
    d.document_type = "Cotización";
    d.category = "Cotizaciones";
  } else if (/factura/.test(source)) {
    d.document_type = "Factura (referencia)";
    d.category = "Documentos legales y tributarios";
  } else if (/contrato|adjudicacion|entrega.recepcion/.test(source)) {
    d.document_type = /adjudicacion/.test(source)
      ? "Adjudicación"
      : /entrega.recepcion/.test(source)
        ? "Acta de entrega-recepción"
        : "Contrato";
    d.category =
      /municip|ministerio|entidad contratante|contratacion publica|codigo del proceso/.test(source)
        ? "Contratación pública / Estado"
        : "Contratos privados";
  } else if (/manual|procedimiento|proceso de fabricacion/.test(source)) {
    d.document_type = "Manual / proceso";
    d.category = "Manuales y procesos";
  } else if (/certificado/.test(source)) {
    d.document_type = "Certificado";
    d.category = "Certificados";
  }
  const labels: Record<keyof typeof d.metadata, string> = {
    client_name: "cliente|señor|señora",
    project_name: "proyecto|obra",
    person_name: "persona|trabajador",
    supplier_name: "proveedor",
    number:
      "número de cotización|numero de cotizacion|cotización no\.?|cotizacion no\.?|número de documento|número de factura",
    description: "descripción|descripcion|objeto(?: del contrato)?",
    payment_terms: "forma de pago|condiciones de pago",
    delivery_term: "plazo(?: de entrega| de ejecución)?|tiempo de entrega",
    work_type: "tipo de obra",
    contract_date: "fecha del contrato",
    contract_amount: "monto del contrato",
    institution: "institución|institucion|entidad contratante",
    process_code: "código del proceso|codigo del proceso",
    contract_number: "número de contrato|numero de contrato",
    status: "estado",
    responsible: "responsable",
  };
  for (const key of Object.keys(labels) as Array<keyof typeof d.metadata>)
    d.metadata[key] = line(text, labels[key]);
  d.person_name = d.metadata.person_name;
  const date = line(text, "fecha(?: de emisión| de emision)?");
  const match = date.match(/\b(\d{2})[\/-](\d{2})[\/-](\d{4})\b/);
  const iso =
    date.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ||
    (match ? `${match[3]}-${match[2]}-${match[1]}` : "");
  if (iso && !Number.isNaN(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso)
    d.document_date = iso;
  const amounts = [
    ...text.matchAll(
      /(?:^|\n)\s*(?:valor total|total|monto(?: del contrato)?|valor)\s*[:：]\s*([^\n]+)/gi,
    ),
  ]
    .map((m) => parseDocumentAmount(m[1]!))
    .filter((v): v is number => v !== null);
  const unique = [...new Set(amounts)];
  if (unique.length === 1) d.amount = unique[0]!;
  else if (unique.length > 1)
    warnings.push(
      "Hay varios importes: revise el valor, no se seleccionó ninguno automáticamente.",
    );
  const includes = (name: string) => name.trim().length > 3 && source.includes(n(name.trim()));
  const clientIds = data.clients.filter((c) => includes(c.name)).map((c) => c.id);
  const projectIds = data.projects
    .filter((p) => includes(p.name) || (p.code && includes(p.code)))
    .map((p) => p.id);
  const supplierIds = data.suppliers
    .filter((s) => includes(s.name) || (s.company && includes(s.company)))
    .map((s) => s.id);
  const people = [...new Set(data.laborEntries.map((l) => l.person).filter((p) => includes(p)))];
  if (clientIds.length === 1) d.client_id = clientIds[0]!;
  if (projectIds.length === 1) d.project_id = projectIds[0]!;
  if (supplierIds.length === 1) d.supplier_id = supplierIds[0]!;
  if (people.length === 1) d.person_name = people[0]!;
  if (!text.trim())
    warnings.push(
      "No se obtuvo texto. Complete la ficha manualmente; el archivo puede archivarse igualmente.",
    );
  warnings.push(
    "Son sugerencias de lectura local y reglas, no datos confirmados. Revise antes de guardar.",
  );
  if (isSensitive(d)) {
    d.privacy = "Privado";
    d.use_in_ai = false;
  }
  return { draft: enforcePrivacy(d), clientIds, projectIds, supplierIds, people, warnings };
}

import { isCustomerPaymentQuestion } from "./customer-payments-query";
import { blankDocument, blankMetadata } from "../documents/model";
import { quoteSummary } from "../quote-summary";
import type { DocumentRecord } from "../documents/model";
import { normalizeDocumentText as n } from "../documents/model";
import type { StoreData } from "../supabase-repo";

export interface DocumentContext {
  ids: string[];
  selectedId?: string | undefined;
  clientId?: string | undefined;
}
export interface DocumentReply {
  text: string;
  documents: DocumentRecord[];
  context: DocumentContext;
}
const stop = new Set(
  "datos informacion detalle detalles proyecto proyectos cliente clientes busca buscame buscar muestra muestrame dame dime quiero necesito por favor lo la el los las de del un una al en que habiamos hicimos puesto era es le me cuanto cual con para del este esta esa ese ultima ultimo anterior documento documentos cotizacion cotizaciones contrato contratos ver abre abrela abrir original senora senor creo unos dias hace".split(
    " ",
  ),
);
const words = (s: string) => n(s).match(/[a-z0-9]+/g) || [];
function distance(a: string, b: string) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(
        row[j - 1]! + 1,
        prev[j]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = row;
  }
  return prev[b.length]!;
}
const concept = (w: string) =>
  (
    ({
      color: "policrom",
      colores: "policrom",
      policromada: "policrom",
      policromado: "policrom",
      blanca: "blanc",
      blanco: "blanc",
      arroz: "arroc",
      arrocera: "arroc",
      centimetros: "cm",
      centimetro: "cm",
      presupuesto: "cotizacion",
    }) as Record<string, string>
  )[w] || w;
function similar(a: string, b: string) {
  a = concept(a);
  b = concept(b);
  return (
    a === b ||
    (a.length >= 4 && b.startsWith(a)) ||
    (a.length >= 5 && b.length >= 5 && distance(a, b) <= 1)
  );
}
export function searchableDocument(
  d: DocumentRecord,
  data: Pick<StoreData, "clients" | "projects" | "suppliers">,
) {
  const client = data.clients.find((c) => c.id === d.client_id);
  return [
    d.title,
    d.original_name,
    d.document_type,
    d.category,
    d.document_date,
    d.amount?.toString(),
    d.person_name,
    client?.name,
    client?.organization,
    data.projects.find((p) => p.id === d.project_id)?.name,
    data.suppliers.find((p) => p.id === d.supplier_id)?.name,
    ...Object.values(d.metadata),
  ]
    .filter(Boolean)
    .join(" ");
}
export const canConsultDocument = (d: DocumentRecord) => d.use_in_ai;
export function isDocumentQuestion(q: string, context?: DocumentContext) {
  const s = n(q);
  // Explicit ledger questions take precedence over a previous document context.
  if (
    (isCustomerPaymentQuestion(q) ||
      /\b(pagos|pague|pagamos|pagando|abonado|abonos|abone|costos?|gastos?)\b|\bhe pagado\b/.test(
        s,
      )) &&
    !/document|cotiz|contrato|presupuesto|forma de pago/.test(s)
  )
    return false;
  return (
    /document|cotiz|contrato|presupuesto|busca|encuentra/.test(s) ||
    !!(
      context?.ids.length &&
      /ultima|ultimo|anterior|primera|segunda|tercera|abre|original|esa|ese|cuanto|forma de pago|entrega|color|blanc|policrom|centimetro|\bcm\b|octubre|septiembre/.test(
        s,
      )
    )
  );
}
export function documentConversation(
  question: string,
  docs: DocumentRecord[],
  data: Pick<StoreData, "clients" | "projects" | "suppliers">,
  context: DocumentContext = { ids: [] },
  semanticIds: string[] = [],
  auxiliary: Record<string, string> = {},
): DocumentReply {
  const q = n(question);
  const eligible = docs.filter(canConsultDocument);
  const terms = words(question).filter((w) => !stop.has(w) && w.length > 1);
  const prior = eligible.filter((d) => context.ids.includes(d.id));
  const follow =
    prior.length > 0 &&
    /ultima|ultimo|anterior|primera|segunda|tercera|abre|original|esa|ese|forma de pago|cuanto|color|blanc|policrom|entrega/.test(
      q,
    );
  let candidates = follow ? prior : eligible;
  const kind = /cotiz|presupuesto/.test(q) ? "Cotización" : /contrato/.test(q) ? "Contrato" : null;
  if (kind) candidates = candidates.filter((d) => d.document_type === kind);
  const useful = terms.filter(
    (t) =>
      !["forma", "pago", "entrega", "precio", "valor", "total", "octubre", "septiembre"].includes(
        t,
      ),
  );
  if (useful.length) {
    const ranked = candidates
      .map((d) => {
        const corpus = words(searchableDocument(d, data) + " " + (auxiliary[d.id] || ""));
        return { d, hits: useful.filter((t) => corpus.some((w) => similar(t, w))).length };
      })
      .filter((r) => r.hits > 0)
      .sort((a, b) => b.hits - a.hits);
    if (ranked.length)
      candidates = ranked.filter((r) => r.hits === ranked[0]!.hits).map((r) => r.d);
    else if (!follow) candidates = candidates.filter((d) => semanticIds.includes(d.id));
  }
  const months = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ];
  const month = months.findIndex((m) => q.includes(m));
  if (month >= 0)
    candidates = candidates.filter((d) => Number(d.document_date.slice(5, 7)) === month + 1);
  const year = q.match(/\b20\d{2}\b/)?.[0];
  if (year) candidates = candidates.filter((d) => d.document_date.startsWith(year));
  candidates.sort(
    (a, b) =>
      (b.document_date || b.created_at).localeCompare(a.document_date || a.created_at) ||
      a.id.localeCompare(b.id),
  );
  if (!candidates.length)
    return {
      text: "No lo encuentro con seguridad entre los documentos autorizados para Valverde IA. Puedes revisar Documentos o darme otro dato.",
      documents: [],
      context: { ids: [] },
    };
  let selected: DocumentRecord | undefined;
  if (/anterior/.test(q)) {
    const index = candidates.findIndex((d) => d.id === context.selectedId);
    selected = candidates[index >= 0 ? index + 1 : 1];
    if (!selected)
      return {
        text: "No encontré una cotización o documento anterior dentro de estos resultados.",
        documents: [],
        context,
      };
  } else if (/ultima|ultimo|primera/.test(q)) selected = candidates[0];
  else if (/segunda/.test(q)) selected = candidates[1];
  else if (/tercera/.test(q)) selected = candidates[2];
  else if (follow && context.selectedId)
    selected = candidates.find((d) => d.id === context.selectedId);
  if (!selected && candidates.length === 1) selected = candidates[0];
  const next = {
    ids: (follow ? prior : candidates).map((d) => d.id),
    selectedId: selected?.id,
    clientId: selected?.client_id || context.clientId,
  };
  if (!selected)
    return {
      text: `Encontré ${candidates.length} documentos relacionados. ¿Cuál quieres consultar?`,
      documents: candidates.slice(0, 8),
      context: next,
    };
  const base = `${selected.title}${selected.document_date ? " · " + selected.document_date : ""}.`;
  let detail = "";
  if (/forma de pago|anticipo|contra entrega/.test(q))
    detail =
      selected.metadata.payment_terms ||
      "No hay una forma de pago registrada con seguridad. Revisa el original.";
  else if (/entrega|plazo/.test(q))
    detail =
      selected.metadata.delivery_term ||
      "No hay un plazo registrado con seguridad. Revisa el original.";
  else if (/color|blanc|policrom|cuanto|precio|valor/.test(q)) {
    // Do not attribute the document total to a particular variant without evidence.
    if (/color|blanc|policrom/.test(q))
      detail = selected.metadata.description
        ? `Descripción registrada: ${selected.metadata.description}. No puedo confirmar el precio de esa variante por separado; revisa el original.`
        : "No hay un precio confirmado para esa variante; revisa el original.";
    else
      detail =
        selected.amount == null
          ? "No hay un valor registrado con seguridad. Revisa el original."
          : `Valor registrado: ${new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(selected.amount)}. No implica un pago realizado.`;
  } else if (/abre|original/.test(q)) detail = "Puedes abrirlo con «Ver documento original».";
  else
    detail = [
      selected.metadata.description,
      selected.metadata.payment_terms && `Pago: ${selected.metadata.payment_terms}`,
      selected.metadata.delivery_term && `Entrega: ${selected.metadata.delivery_term}`,
    ]
      .filter(Boolean)
      .join("\n");
  const raw = auxiliary[selected.id];
  if (raw && /color|blanc|policrom|forma de pago|anticipo|entrega|centimetro|\bcm\b/.test(q)) {
    const keys = /forma de pago|anticipo/.test(q)
      ? ["pago", "anticipo", "contra entrega"]
      : /entrega|plazo/.test(q)
        ? ["entrega", "plazo"]
        : /color|policrom/.test(q)
          ? ["policrom", "color"]
          : /blanc/.test(q)
            ? ["blanc"]
            : ["cm", "centimetro"];
    const lines = raw
      .split(/\n/)
      .filter((line) => keys.some((k) => n(line).includes(k)))
      .slice(0, 4);
    if (lines.length)
      detail =
        "Lectura auxiliar del original (confirma en el archivo; puede contener errores de OCR):\n" +
        lines.map((l) => l.trim().slice(0, 500)).join("\n");
  }
  return { text: [base, detail].filter(Boolean).join("\n"), documents: [selected], context: next };
}

export function quoteDocuments(data: Pick<StoreData, "quotes" | "clients">): DocumentRecord[] {
  return data.quotes.map((q) => ({
    ...blankDocument(),
    use_in_ai: true, // Existing operational quotes retain their current assistant access.
    id: `quote:${q.id}`,
    title: `${q.code} · ${q.workName}`,
    document_type: "Cotización",
    category: "Cotizaciones",
    client_id: q.clientId,
    project_id: q.projectId || "",
    document_date: q.date,
    amount: quoteSummary(q).finalPrice,
    path: null,
    original_name: "",
    mime_type: "",
    size_bytes: 0,
    created_at: q.date,
    updated_at: q.date,
    metadata: {
      ...blankMetadata(),
      client_name: data.clients.find((c) => c.id === q.clientId)?.name || "",
      description: [q.description, q.dimensions && `Medidas: ${q.dimensions}`]
        .filter(Boolean)
        .join(" · "),
      number: q.code,
    },
  }));
}

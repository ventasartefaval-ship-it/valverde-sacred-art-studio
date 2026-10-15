/** Writes require explicit review and server-side confirmation. */
export const VOICE_COMMAND_WRITES_ENABLED = true;
export type CommandKind =
  "expense" | "supplier_payment" | "income" | "client" | "payment_direction";
export interface CommandDraft {
  kind: CommandKind;
  project: string;
  purchase: string;
  amount: string;
  date: string;
  method: string;
  name: string;
  organization: string;
  concept: string;
  expectedPaid: number;
}
export const normalizeCommand = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
/** No API, no writes: only a proposal. Ambiguous values remain for explicit selection. */
export interface VoiceCommandContext {
  supplierNames?: string[];
  today?: string;
  projects?: { id: string; name: string; code?: string }[];
  purchases?: { id: string; projectId: string; supplierId: string; paid: number }[];
  suppliers?: { id: string; name: string; company: string }[];
}
/** Direction is explicit: an ambiguous abono never becomes income automatically. */
export function parseVoiceCommand(
  text: string,
  context: VoiceCommandContext = {},
): CommandDraft | null {
  const q = normalizeCommand(text);
  if (
    /^(?:valverde[, ]+)?(?:muestra|muestrame|mostrar|consulta|consultar|cuanto|cuantos|cuales|ver|dime)\b/.test(
      q,
    )
  )
    return null;
  const shortWrite = /^(?:valverde[, ]+)?(?:abona|abonar|recibi|recibimos)\b/.test(q);
  if (
    !shortWrite &&
    !/\b(registra|registrar|registre|registro|ingresa|ingresar|ingrese|anota|anotar|crea|crear|cree|agrega|agregar)\b/.test(
      q,
    )
  )
    return null;
  const supplier =
    /\b(proveedor|proveedora|proveedores|cuenta por pagar)\b/.test(q) ||
    (context.supplierNames ?? []).some((name) => {
      const n = normalizeCommand(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return n && new RegExp(`\\b(?:a|para)\\s+(?:el |la )?${n}\\b`).test(q);
    });
  const customer =
    /^(?:valverde[, ]+)?(?:recibi|recibimos)\b/.test(q) ||
    /\b(cliente|comprador|ingreso|cobro)\b/.test(q) ||
    /\b(?:del|de la) (?:padre|cliente|comprador)\b/.test(q);
  const payment = shortWrite || /\b(abono|pago|anticipo|ingreso|cobro|dinero recibido)\b/.test(q);
  const kind: CommandKind | null =
    /\b(?:como cliente|nuevo cliente|cliente nuevo)\b/.test(q) ||
    (!payment && /\bcliente\b/.test(q))
      ? "client"
      : payment
        ? supplier && !customer
          ? "supplier_payment"
          : customer && !supplier
            ? "income"
            : "payment_direction"
        : /\bgasto\b/.test(q)
          ? "expense"
          : null;
  if (!kind) return null;
  const amount =
    q
      .match(
        /\b(?:pago|abono|abona|abonar|recibi|recibimos|anticipo|ingreso|cobro|gasto)(?:\s+(?:de|por))?\s+\$?(\d+(?:[.,]\d{1,2})?)(?=\s|$)/,
      )?.[1]
      ?.replace(",", ".") || "";
  const clientText = text.trim().replace(/[.!?]+$/, "");
  const client =
    clientText.match(
      /(?:registra(?:r)?|registre|registro|ingresa(?:r)?|ingrese|crea(?:r)?|cree|agrega(?:r)?)\s+(?:al?\s+)?(.+?)\s*,?\s+de\s+(?:la\s+)?(.+?)\s+como\s+cliente/i,
    ) ||
    clientText.match(
      /(?:un\s+)?(?:nuevo\s+)?cliente\s*[,.:]?\s*(?:(?:que\s+es|llamado|de\s+nombre)\s+)?(?:el\s+)?(.+?)\s*,?\s+de\s+(?:la\s+)?(.+)$/i,
    );
  const clientByComma =
    kind === "client"
      ? clientText.match(
          /(?:nuevo\s+)?cliente\s*[,.:]?\s*(?:que\s+es\s+)?(?:el\s+)?(.+?)\s*,\s*((?:iglesia|parroquia|congregación|colegio|institución)\b.+)$/i,
        )
      : null;
  const clientFields = client || clientByComma;
  const projects = (context.projects || []).filter(
    (p) =>
      (p.name && q.includes(normalizeCommand(p.name))) ||
      (p.code && q.includes(normalizeCommand(p.code))),
  );
  const project = projects.length === 1 ? projects[0] : undefined;
  const suppliers = (context.suppliers || []).filter((s) =>
    [s.name, s.company].filter(Boolean).some((n) => q.includes(normalizeCommand(n))),
  );
  const purchases =
    project && suppliers.length === 1
      ? (context.purchases || []).filter(
          (p) => p.projectId === project.id && p.supplierId === suppliers[0]!.id,
        )
      : [];
  const purchase = kind === "supplier_payment" && purchases.length === 1 ? purchases[0] : undefined;
  return {
    kind,
    amount,
    project: project?.id || "",
    purchase: purchase?.id || "",
    date: commandDate(q, context.today),
    method:
      ["Efectivo", "Transferencia", "Depósito", "Cheque", "Tarjeta", "Otro"].find((method) =>
        new RegExp(`\\b${normalizeCommand(method)}\\b`).test(q),
      ) ?? "",
    name: clientFields?.[1]?.trim() || "",
    organization: clientFields?.[2]?.trim() || "",
    concept: text.trim(),
    expectedPaid: purchase?.paid || 0,
  };
}
function commandDate(q: string, today?: string): string {
  const iso = q.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  if (iso) return validDate(iso) ? iso : "";
  if (today && /\bhoy\b/.test(q)) return today;
  if (today && /\bayer\b/.test(q)) {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  return "";
}
export function validDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function commandPayload(d: CommandDraft) {
  if (d.kind === "payment_direction")
    throw new Error("Seleccione si es un pago a proveedor o un cobro de cliente.");
  if (d.kind === "client") {
    if (!d.name.trim()) throw new Error("Indique el nombre del cliente.");
    return { kind: d.kind, name: d.name.trim(), organization: d.organization.trim() };
  }
  if (!d.project || !validDate(d.date) || !d.method || !d.concept.trim())
    throw new Error("Revise proyecto, fecha, forma de pago y concepto.");
  if (!/^\d+(?:\.\d{1,2})?$/.test(d.amount) || Number(d.amount) <= 0)
    throw new Error("Indique un importe positivo con máximo dos decimales.");
  if (d.kind === "supplier_payment" && !d.purchase)
    throw new Error("Seleccione la cuenta pendiente del proveedor. No se creará otra deuda.");
  if (d.kind === "expense" && !d.name.trim())
    throw new Error("Indique el proveedor o responsable.");
  return {
    kind: d.kind,
    project: d.project,
    purchase: d.purchase || null,
    amount: Number(d.amount),
    date: d.date,
    method: d.method,
    name: d.name.trim(),
    concept: d.concept.trim(),
    expected_paid: d.expectedPaid,
  };
}

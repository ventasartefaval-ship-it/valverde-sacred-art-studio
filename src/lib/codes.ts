import type { Client, Project, Purchase, Quote } from "./types";

/** Año usado en los códigos con periodo, p. ej. COT-2026-0001. */
export function codeYear(date = new Date()) {
  return date.getFullYear();
}

function sequenceFrom(codes: (string | undefined)[], prefix: string) {
  const max = codes.reduce((best, code) => {
    if (!code || !code.startsWith(`${prefix}-`)) return best;
    const tail = Number(code.split("-").pop());
    return Number.isFinite(tail) ? Math.max(best, tail) : best;
  }, 0);
  return max + 1;
}

function pad(n: number, width = 4) {
  return String(n).padStart(width, "0");
}

/** CLI-0001 */
export function nextClientCode(clients: Client[]) {
  return `CLI-${pad(sequenceFrom(clients.map((c) => c.code), "CLI"))}`;
}

/** COT-2026-0001 */
export function nextQuoteCode(quotes: Quote[], year = codeYear()) {
  const prefix = `COT-${year}`;
  return `${prefix}-${pad(sequenceFrom(quotes.map((q) => q.code), prefix))}`;
}

/** PRO-2026-0001 */
export function nextProjectCode(projects: Project[], year = codeYear()) {
  const prefix = `PRO-${year}`;
  return `${prefix}-${pad(sequenceFrom(projects.map((p) => p.code), prefix))}`;
}

/** PAG-2026-0001 (secuencia única entre todas las obras) */
export function nextPaymentCode(projects: Project[], year = codeYear()) {
  const prefix = `PAG-${year}`;
  const codes = projects.flatMap((p) => (p.payments ?? []).map((x) => x.code));
  return `${prefix}-${pad(sequenceFrom(codes, prefix))}`;
}

/** COM-2026-0001 */
export function nextPurchaseCode(purchases: Purchase[], year = codeYear()) {
  const prefix = `COM-${year}`;
  return `${prefix}-${pad(sequenceFrom(purchases.map((c) => c.code), prefix))}`;
}

/** PRV-0001 */
export function nextSupplierCode(codes: (string | undefined)[]) {
  return `PRV-${pad(sequenceFrom(codes, "PRV"))}`;
}

/** Búsqueda por código o texto libre, útil para trazabilidad. */
export function matchesCode(code: string | undefined, query: string) {
  if (!code) return false;
  return code.toLowerCase().includes(query.trim().toLowerCase());
}

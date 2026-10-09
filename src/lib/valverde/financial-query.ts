import type { StoreData } from "../supabase-repo";
import type { WorkType } from "../types";
import { normalize } from "./knowledge";

export interface FinancialQuery {
  metric: "cost" | "paid" | "pending" | "agreed";
  scope?: "production" | "operating";
  workType?: WorkType;
  projectId?: string;
  person?: string;
  supplierId?: string;
  category?: string;
  stage?: string;
  status?: "paid" | "partial" | "pending";
  from?: string;
  to?: string;
}
export interface FinancialRow {
  id: string;
  person: string;
  concept: string;
  project: string;
  date: string;
  amount: number;
}
export interface FinancialResult {
  rows: FinancialRow[];
  total: number;
  error?: string;
  warning?: string;
}
const n = (s: string) => normalize(s || "").trim();
const materialCategories = new Set([
  "materiales",
  "resina",
  "fibra de vidrio",
  "estireno",
  "caucho",
  "silicona",
  "catalizador",
  "desmoldante",
  "masilla",
  "pintura",
  "pigmentos",
  "polvo de marmol",
  "material de estructura",
  "lienzo",
  "bastidor",
  "imprimacion",
  "oleos",
  "mediums",
  "barniz",
]);
export function categoryMatches(actual: string, category?: string): boolean {
  if (!category) return true;
  return n(category) === "materiales"
    ? materialCategories.has(n(actual))
    : n(actual) === n(category);
}
/** Central read-only aggregation. Inputs must be a fresh authorized database snapshot. */
export function queryFinancial(d: StoreData, q: FinancialQuery): FinancialResult {
  const empty = (error: string): FinancialResult => ({ rows: [], total: 0, error });
  const purchaseMetric = q.metric !== "cost";
  if (q.metric === "paid" && d.supplierPaymentsError) return empty(d.supplierPaymentsError);
  if (purchaseMetric && (q.from || q.to) && !(q.metric === "paid" && d.supplierPayments))
    return empty(
      q.metric === "paid"
        ? "La base guarda el total pagado acumulado, pero no las fechas de cada abono. No puedo calcular pagos de ese período sin inventar fechas."
        : "No hay un historial de saldos o acuerdos por fecha que permita responder ese período con certeza.",
    );
  if (purchaseMetric && (q.stage || q.scope) && !(q.metric === "paid" && d.supplierPayments))
    return empty(
      "Las cuentas de proveedores no registran etapa ni clasificación operativa. No puedo aplicar ese filtro a los pagos o saldos.",
    );
  if (!purchaseMetric && q.status)
    return empty(
      "Los costos registrados no tienen estado de pago. Consulte pagos o saldos pendientes por separado.",
    );
  const projects = new Map(d.projects.map((p) => [p.id, p]));
  const matchProject = (id: string) =>
    (!q.projectId || q.projectId === id) &&
    (!q.workType || projects.get(id)?.workType === q.workType);
  const matchDate = (date: string) => (!q.from || date >= q.from) && (!q.to || date <= q.to);
  const matchPerson = (person: string) =>
    !q.person ||
    n(person) === n(q.person) ||
    (!!q.supplierId &&
      d.suppliers.some(
        (s) => s.id === q.supplierId && [s.name, s.company].some((alias) => n(alias) === n(person)),
      ));
  let rows: FinancialRow[];
  if (q.metric === "paid" && d.supplierPayments) {
    const accounts = d.purchases.filter((p) => {
      const supplier = d.suppliers.find((s) => s.id === p.supplierId);
      const cost = d.expenses.find((e) => e.id === p.sourceCostId);
      const labor = d.laborEntries.find((e) => e.id === p.sourceLaborId);
      const category = cost?.category || (labor ? "Mano de obra" : p.concept);
      return (
        matchProject(p.projectId) &&
        (!q.supplierId || p.supplierId === q.supplierId) &&
        (!q.person || matchPerson(supplier?.name || "") || matchPerson(supplier?.company || "")) &&
        categoryMatches(category, q.category) &&
        (!q.stage || n(cost?.stage || labor?.stage || "") === n(q.stage)) &&
        (!q.scope || (cost?.scope || (labor ? "production" : "")) === q.scope) &&
        (!q.status ||
          (q.status === "paid"
            ? p.paid >= p.total
            : q.status === "partial"
              ? p.paid > 0 && p.paid < p.total
              : p.paid < p.total))
      );
    });
    const ids = new Map(accounts.map((p) => [p.id, p]));
    const entries = d.supplierPayments.filter((e) => ids.has(e.purchaseId));
    const undated =
      entries.filter((e) => !e.date).reduce((sum, e) => sum + Math.round(e.amount * 100), 0) / 100;
    rows = entries
      .filter((e) => !(q.from || q.to) || (!!e.date && matchDate(e.date)))
      .map((e) => {
        const p = ids.get(e.purchaseId)!;
        return {
          id: e.id,
          person: d.suppliers.find((s) => s.id === p.supplierId)?.name || "Sin proveedor",
          concept: p.concept + (e.amount < 0 ? " (ajuste)" : ""),
          project: projects.get(p.projectId)?.name || "Sin proyecto",
          date: e.date,
          amount: e.amount,
        };
      });
    if (rows.some((r) => !Number.isFinite(r.amount)))
      return empty("Hay importes inválidos en los pagos.");
    return {
      rows,
      total: rows.reduce((sum, r) => sum + Math.round(r.amount * 100), 0) / 100,
      ...(undated !== 0
        ? {
            warning: `Hay $${undated.toFixed(2)} de abonos acumulados sin fecha individual${q.from || q.to ? "; no se incluyen en este período" : ""}. No se usó la fecha de compra ni de modificación como fecha de pago.`,
          }
        : {}),
    };
  }

  if (purchaseMetric) {
    const supplierIds = q.person
      ? d.suppliers
          .filter(
            (s) =>
              s.id === q.supplierId ||
              [s.name, s.company].some((alias) => n(alias) === n(q.person!)),
          )
          .map((s) => s.id)
      : [];
    rows = d.purchases
      .filter(
        (p) =>
          matchProject(p.projectId) &&
          (!q.person || supplierIds.includes(p.supplierId)) &&
          (!q.category ||
            new RegExp(`\\b${n(q.category).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(
              n(p.concept),
            )) &&
          (!q.status ||
            (q.status === "paid"
              ? p.paid >= p.total
              : q.status === "partial"
                ? p.paid > 0 && p.paid < p.total
                : p.paid < p.total)),
      )
      .map((p) => ({
        id: p.id,
        person: d.suppliers.find((s) => s.id === p.supplierId)?.name || "Sin proveedor",
        concept: p.concept,
        project: projects.get(p.projectId)?.name || "Sin proyecto",
        date: "",
        amount:
          q.metric === "paid"
            ? p.paid
            : q.metric === "pending"
              ? Math.max(0, p.total - p.paid)
              : p.total,
      }));
  } else {
    rows = d.expenses
      .filter(
        (e) =>
          matchProject(e.projectId) &&
          matchDate(e.date) &&
          matchPerson(e.supplier) &&
          (!q.scope || (e.scope ?? "production") === q.scope) &&
          categoryMatches(e.category, q.category) &&
          (!q.stage || n(e.stage) === n(q.stage)),
      )
      .map((e) => ({
        id: e.id,
        person: e.supplier || "Sin proveedor",
        concept: e.concept,
        project:
          projects.get(e.projectId)?.name ||
          (e.scope === "operating" ? "Gasto operativo" : "Sin proyecto"),
        date: e.date,
        amount: e.amount,
      }));
    if (q.scope !== "operating" && (!q.category || n(q.category) === "mano de obra"))
      rows.push(
        ...d.laborEntries
          .filter(
            (l) =>
              matchProject(l.projectId) &&
              matchDate(l.date) &&
              matchPerson(l.person) &&
              (!q.stage || n(l.stage) === n(q.stage)),
          )
          .map((l) => ({
            id: l.id,
            person: l.person,
            concept: "Mano de obra",
            project: projects.get(l.projectId)?.name || "Sin proyecto",
            date: l.date,
            amount: l.amount,
          })),
      );
  }
  if (rows.some((r) => !Number.isFinite(r.amount)))
    return empty("Hay importes inválidos en los registros; no puedo confirmar un total.");
  return { rows, total: rows.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100 };
}

export function localToday(now: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
/** Only supported, validated dates are consumed; unknown date words remain for clarification. */
export function financialPeriod(
  text: string,
  today: string,
): { rest: string; from?: string; to?: string; error?: string } {
  let rest = text;
  const day = new Date(`${today}T12:00:00Z`);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const monthRange = (year: number, month: number) => ({
    from: iso(new Date(Date.UTC(year, month, 1))),
    to: iso(new Date(Date.UTC(year, month + 1, 0))),
  });
  const consume = (phrase: string, from: string, to: string) => ({
    rest: rest.replace(phrase, " "),
    from,
    to,
  });
  const monthsEs = [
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
  const natural = rest.match(
    new RegExp(
      `\\b(?:del? |desde |entre )?(?:el )?(\\d{1,2})(?: de (${monthsEs.join("|")}))? (?:al|a|hasta|y) (?:el )?(\\d{1,2}) de (${monthsEs.join("|")})(?:(?: de)? (20\\d{2}))?\\b`,
    ),
  );
  const checked = (phrase: string, from: string, to: string) => {
    const valid = (v: string) =>
      !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
    return valid(from) && valid(to) && from <= to
      ? consume(phrase, from, to)
      : { rest, error: "El rango de fechas no es válido. Revisa el día, mes y año." };
  };
  if (natural) {
    const date = (d: string, m: string) =>
      `${natural[5] || today.slice(0, 4)}-${String(monthsEs.indexOf(m) + 1).padStart(2, "0")}-${d.padStart(2, "0")}`;
    return checked(
      natural[0],
      date(natural[1]!, natural[2] || natural[4]!),
      date(natural[3]!, natural[4]!),
    );
  }
  const numeric = [...rest.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/g)];
  if (numeric.length) {
    if (numeric.length > 2) return { rest, error: "Indica un solo rango de fechas." };
    const dates = numeric.map((m) => `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`);
    const result = checked(numeric.map((m) => m[0]).join(" "), dates[0]!, dates[1] || dates[0]!);
    return { ...result, rest: numeric.reduce((v, m) => v.replace(m[0], " "), rest) };
  }
  if (/\bsemana pasada\b/.test(rest)) {
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7) - 7);
    const from = iso(day);
    day.setUTCDate(day.getUTCDate() + 6);
    return consume("semana pasada", from, iso(day));
  }
  if (/\beste mes\b/.test(rest)) return consume("este mes", today.slice(0, 7) + "-01", today);
  if (/\bmes pasado\b/.test(rest)) {
    const range = monthRange(day.getUTCFullYear(), day.getUTCMonth() - 1);
    return consume("mes pasado", range.from, range.to);
  }
  if (/\b(hoy|ayer)\b/.test(rest)) {
    const term = /\bayer\b/.test(rest) ? "ayer" : "hoy";
    if (term === "ayer") day.setUTCDate(day.getUTCDate() - 1);
    return consume(term, iso(day), iso(day));
  }
  if (/\beste ano\b/.test(rest)) return consume("este ano", today.slice(0, 4) + "-01-01", today);
  if (/\besta semana\b/.test(rest)) {
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return consume("esta semana", iso(day), today);
  }
  const valid = (s: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s;
  const dates = rest.match(/\d{4}-\d{2}-\d{2}/g);
  if (dates) {
    if (dates.length > 2 || dates.some((s) => !valid(s)) || (dates[1] && dates[1] < dates[0]!))
      return { rest, error: "Indique un rango válido en formato AAAA-MM-DD." };
    for (const date of dates) rest = rest.replace(date, " ");
    return { rest, from: dates[0]!, to: dates[1] ?? dates[0]! };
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
  const match = rest.match(new RegExp(`\\b(${months.join("|")})(?: de)? (20\\d{2})\\b`));
  if (match) {
    const range = monthRange(Number(match[2]), months.indexOf(match[1]!));
    return consume(match[0], range.from, range.to);
  }
  return { rest };
}

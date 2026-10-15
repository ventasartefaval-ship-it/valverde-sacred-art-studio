import { isCustomerPaymentQuestion } from "./customer-payments-query";
import type { Project, Client } from "../types";
import type { SaleDate, SalesTarget } from "../sales-planning";
import { financialPeriod } from "./financial-query";
import { normalize } from "./knowledge";
export interface CommercialTarget {
  from: string;
  to: string;
  amount: number;
}
export interface SaleDraft {
  client: string;
  project: string;
  amount: string;
  advance: string;
  date: string;
}
export function isSalesQuestion(text: string) {
  const q = normalize(text);
  if (
    /cuentas por cobrar|por cliente|por proyecto/.test(q) ||
    (isCustomerPaymentQuestion(text) && /\b(proyecto|obra|cliente)\b/.test(q))
  )
    return false;
  return (
    (/\b(venta|ventas|vendido|vender|meta|metas|cobrado|cobrar|cobramos)\b/.test(q) ||
      /cuanto.*falta.*alcanzar/.test(q)) &&
    !/\b(comision|comisiones|proveedor|proveedores|prestamo|prestamos|documento|documentos|pdf)\b/.test(
      q,
    )
  );
}
export function saleCommand(text: string) {
  return /\b(?:registra|registrar|anade|agrega|guarda)\s+(?:(?:una|la|esta|nueva)\s+)*venta\b/.test(
    normalize(text),
  );
}
export function targetCommand(text: string) {
  const q = normalize(text);
  return (
    /\b(?:establece|establecer|cambia|modifica|actualiza|pon|fija|define|definir|registra)\s+(?:(?:la|una|mi|nuestra|nueva)\s+)*meta\b/.test(
      q,
    ) || /\b(?:mi|nuestra|la) meta(?: de ventas)? (?:es|sera)\b/.test(q)
  );
}
export function targetAmount(text: string): string {
  const q = normalize(text);
  const values = [...q.matchAll(/(?:\$\s*|\b(?:es|sera|en)\s+\$?)(\d[\d.,]*)(?=\s|$|[,;])/g)]
    .filter((m) => !/^en\s+20\d{2}$/.test(m[0]))
    .map((m) => amountValue(m[1]!))
    .filter(Number.isFinite);
  return values.length === 1 ? String(values[0]) : "";
}
export function targetPeriod(text: string, today: string) {
  const months =
    normalize(text).match(
      /\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/g,
    ) ?? [];
  if (new Set(months).size > 1)
    throw new Error("Seleccione un mes por meta; revise cada mes por separado.");
  return resolveSalesPeriod(text, today);
}
export function amountValue(raw: string) {
  let s = raw.replace(/[$\s]/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, "");
  else s = s.replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
}
/** Accept dictated amounts without guessing unknown words. */
export function spokenAmount(raw: string) {
  const numeric = amountValue(raw.replace(/d[oó]lares?|usd/gi, "").trim());
  if (Number.isFinite(numeric)) return numeric;
  const words = normalize(raw)
    .replace(/dolares?|usd/g, "")
    .trim()
    .split(/\s+/);
  const values: Record<string, number> = {
    cero: 0,
    un: 1,
    uno: 1,
    una: 1,
    dos: 2,
    tres: 3,
    cuatro: 4,
    cinco: 5,
    seis: 6,
    siete: 7,
    ocho: 8,
    nueve: 9,
    diez: 10,
    once: 11,
    doce: 12,
    trece: 13,
    catorce: 14,
    quince: 15,
    dieciseis: 16,
    diecisiete: 17,
    dieciocho: 18,
    diecinueve: 19,
    veinte: 20,
    veintiuno: 21,
    veintidos: 22,
    veintitres: 23,
    veinticuatro: 24,
    veinticinco: 25,
    veintiseis: 26,
    veintisiete: 27,
    veintiocho: 28,
    veintinueve: 29,
    treinta: 30,
    cuarenta: 40,
    cincuenta: 50,
    sesenta: 60,
    setenta: 70,
    ochenta: 80,
    noventa: 90,
    cien: 100,
    ciento: 100,
    doscientos: 200,
    trescientos: 300,
    cuatrocientos: 400,
    quinientos: 500,
    seiscientos: 600,
    setecientos: 700,
    ochocientos: 800,
    novecientos: 900,
  };
  let total = 0,
    group = 0;
  for (const w of words) {
    if (w === "y") continue;
    if (w === "mil") {
      total += (group || 1) * 1000;
      group = 0;
    } else if (values[w] !== undefined) group += values[w]!;
    else return NaN;
  }
  return words.length && words[0] ? total + group : NaN;
}
export function draftSale(text: string, today: string): SaleDraft {
  const clean = text.trim().replace(/[.!]+$/, "");
  const draft: SaleDraft = { client: "", project: "", amount: "", advance: "", date: today };
  const complete = clean.match(
    /(?:venta\s+(?:de\s+)?|vend[ií]\s+)(?:un(?:a)?\s+)?(.+?)\s+por\s+(.+?)\s+(?:al?|para)\s+(?:(?:el\s+)?señor(?:a)?\s+)?(.+?)(?:,?\s+con\s+(?:un\s+)?(?:anticipo|abono)\s+(?:de\s+)?(.+))?$/i,
  );
  const setAmount = (key: "amount" | "advance", raw: string | undefined) => {
    if (raw) {
      const v = spokenAmount(raw);
      if (Number.isFinite(v)) draft[key] = String(v);
    }
  };
  if (complete) {
    draft.project = complete[1]!.trim();
    draft.client = complete[3]!.replace(/,$/, "").trim();
    setAmount("amount", complete[2]);
    setAmount("advance", complete[4]);
  }
  // Independently extract fields, so one missed word never erases the rest.
  const client = clean.match(
    /(?:^|[,;]\s*|\b)(?:cliente(?:\s+es)?|al señor|a la señora)\s*:?\s+(.+?)(?=[,;]|\s+con\s+(?:un\s+)?(?:anticipo|abono)|$)/i,
  );
  const concept = clean.match(
    /(?:concepto|obra)\s*:?\s+(.+?)(?=[,;]|\s+(?:por|valor|precio)\s|$)/i,
  );
  const amount = clean.match(
    /(?:valor(?:\s+de\s+la\s+venta)?|precio|total)(?:\s+es|\s+de)?\s*:?\s+(.+?)(?=[,;](?:\s|$)|\s+(?:y\s+)?(?:con|anticipo|abono|cliente)|$)/i,
  );
  const advance = clean.match(
    /(?:anticipo|abono)(?:\s+(?:recibido|de|es))?\s*:?\s+(.+?)(?=[,;](?:\s|$)|$)/i,
  );
  if (client) draft.client = client[1]!.trim();
  if (concept) draft.project = concept[1]!.trim();
  setAmount("amount", amount?.[1]);
  setAmount("advance", advance?.[1]);
  if (/sin anticipo|no (?:hubo|hay) anticipo/i.test(clean)) draft.advance = "0";
  // Short dictation: "venta Sagrado Corazón 2000 abono 1000 encargo".
  const short = clean.match(
    /\bventa\s+(?:de\s+)?(?:un(?:a)?\s+)?(.+?)\s+(?:por\s+)?\$?(\d[\d.,]*)(?:\s+d[oó]lares?)?(?=\s|$)/i,
  );
  if (short) {
    if (!draft.project) draft.project = short[1]!.trim();
    if (!draft.amount) setAmount("amount", short[2]);
  }
  const shortAdvance = clean.match(
    /\b(?:anticipo|abono)(?:\s+(?:recibido|de|es))?\s*:?\s*\$?(\d[\d.,]*)(?=\s|$)/i,
  );
  if (shortAdvance) setAmount("advance", shortAdvance[1]);
  return draft;
}
export function salesPeriod(text: string, today: string) {
  const q = normalize(text);
  const period = financialPeriod(q.replace(/este mes/g, today.slice(0, 7)), today);
  if (period.error) throw new Error(period.error);
  if (period.from && period.to) return { from: period.from, to: period.to };
  if (
    /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|semana|ayer|hoy|desde|entre)\b|\d{4}-/.test(
      q,
    )
  )
    throw new Error("Indica un mes o un rango de fechas válido.");
  return monthPeriod(today.slice(0, 7));
}
export function monthPeriod(month: string) {
  const [y, m] = month.split("-").map(Number);
  return { from: month + "-01", to: new Date(Date.UTC(y!, m!, 0, 12)).toISOString().slice(0, 10) };
}
export function resolveSalesPeriod(text: string, today: string) {
  if (/\b(?:este mes|del mes|en el mes|mes actual)\b/.test(normalize(text)))
    return monthPeriod(today.slice(0, 7));
  return salesPeriod(text, today);
}
const cents = (v: number) => Math.round(v * 100);
export function commercialReport(
  projects: Project[],
  dates: SaleDate[],
  period: { from: string; to: string },
  today: string,
  target?: number,
) {
  const inside = (d: string) => d >= period.from && d <= period.to && d <= today;
  const ids = new Set(dates.filter((d) => inside(d.sale_date)).map((d) => d.project_id));
  const rows = projects.filter((p) => ids.has(p.id));
  const collected = (p: Project) =>
    p.payments.length ? p.payments.reduce((s, x) => s + cents(x.amount), 0) : cents(p.advance);
  const soldC = rows.reduce((s, p) => s + cents(p.price), 0);
  const collectedC = rows.reduce((s, p) => s + collected(p), 0);
  // Cash uses actual payment dates, regardless of the sale's month. Legacy advances have no date.
  const cashC = projects.reduce(
    (s, p) => s + p.payments.filter((x) => inside(x.date)).reduce((a, x) => a + cents(x.amount), 0),
    0,
  );
  const undatedC = projects
    .filter((p) => !p.payments.length)
    .reduce((s, p) => s + cents(p.advance), 0);
  const balanceC = rows.reduce((s, p) => s + Math.max(cents(p.price) - collected(p), 0), 0);
  const remaining = target == null ? null : Math.max(cents(target) - soldC, 0) / 100;
  const first = today > period.from ? today : period.from;
  const days =
    first > period.to
      ? 0
      : Math.round(
          (Date.parse(period.to + "T12:00:00Z") - Date.parse(first + "T12:00:00Z")) / 86400000,
        ) + 1;
  return {
    rows,
    sold: soldC / 100,
    collected: collectedC / 100,
    cash: cashC / 100,
    undatedCash: undatedC / 100,
    balance: balanceC / 100,
    count: rows.length,
    remaining,
    percent: target && target > 0 ? (soldC / cents(target)) * 100 : null,
    daily: remaining == null || !days ? null : Math.ceil((remaining * 100) / days) / 100,
    days,
  };
}
export function targetFor(
  period: { from: string; to: string },
  targets: SalesTarget[],
  custom: CommercialTarget[],
) {
  const month = period.from.slice(0, 7);
  if (period.from === monthPeriod(month).from && period.to === monthPeriod(month).to)
    return targets.find((t) => t.month === month)?.amount;
  return custom.find((t) => t.from === period.from && t.to === period.to)?.amount;
}
export function clientMatches(clients: Client[], name: string) {
  const q = normalize(name).trim();
  return q
    ? clients.filter((c) => normalize(c.name).includes(q) || q.includes(normalize(c.name)))
    : [];
}
export function commercialText(
  r: ReturnType<typeof commercialReport>,
  period: { from: string; to: string },
  goal?: number,
) {
  const money = (v: number) =>
    new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(v);
  return `Del ${period.from} al ${period.to}: ${r.count} ventas cerradas por ${money(r.sold)}. Cobros con fecha en este período (de cualquier venta): ${money(r.cash)}. De las ventas cerradas en este período: cobrado acumulado ${money(r.collected)} y saldo pendiente ${money(r.balance)}. ${goal == null ? "No hay meta guardada para este período." : `Meta de ventas: ${money(goal)}; cumplimiento ${r.percent?.toFixed(1)}%; faltan ${money(r.remaining!)}. ${r.days ? `Se necesitan ${money(r.daily!)} diarios durante ${r.days} días calendario restantes (incluido hoy si corresponde).` : "El período terminó; no hay días restantes."}`} ${r.undatedCash > 0 ? `Hay ${money(r.undatedCash)} de anticipos históricos sin fecha individual, excluidos de los cobros del período.` : ""}`;
}

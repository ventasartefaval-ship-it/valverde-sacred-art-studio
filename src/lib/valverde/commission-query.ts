import type { StoreData } from "../supabase-repo";
import type { Answer } from "./assistant";
import { normalize } from "./knowledge";
import { financialPeriod, localToday } from "./financial-query";
import { commissionHistory } from "../commission-history";
import { commissionCurrency as money, commissionMoney } from "../commissions";
export function commissionAnswer(
  question: string,
  d: StoreData,
  today = localToday(),
): Answer | null {
  const q = normalize(question)
    .replace(/[¿?!.;,]/g, " ")
    .replace(/\bkiara\b/g, "chiara")
    .replace(/\s+/g, " ")
    .trim();
  const paid = /\b(pague|pagado|pagos|pago|abonos|abonado|abone|pagadas)\b/.test(q);
  const pending = /\b(debo|pendientes|pendiente|deuda|saldo)\b/.test(q);
  const sellers = (d.sellers || []).filter((s) =>
    normalize(s.name)
      .split(/\s+/)
      .some((w) => w.length > 2 && q.split(" ").includes(w)),
  );
  const explicit = /comision|vendedor/.test(q);
  if (!(paid || pending) || (!explicit && !sellers.length)) return null;
  // Historical/project-only questions retain their existing specialized route.

  const missing = (text: string): Answer => ({ kind: "missing", text, sources: [] });
  if (sellers.length > 1)
    return missing(
      "Hay varios vendedores mencionados. Consulta uno por vez o pide todos los vendedores.",
    );
  const period = financialPeriod(q, today);
  if (period.error) return missing(period.error);
  let rest = period.rest;
  if (sellers[0])
    for (const w of normalize(sellers[0].name).split(" "))
      rest = rest.replace(new RegExp(`\\b${w}\\b`, "g"), " ");
  const filler = new Set(
    "que comisiones comision vendedor vendedores todos todas cada cuanto cuanta cuantos he le a al del el de la las los y por para en durante entre hasta desde este esta mes semana dame dime muestra muestrame pagos pago pague pagado pagadas abonos abonado abone pendientes pendiente debo deuda saldo saldos tengo todavia total nombres con quiero saber realizados atrasadas atrasada historicas historica proyectos proyecto obra obras".split(
      " ",
    ),
  );
  const unknown = rest.split(/\s+/).filter((w) => w && !filler.has(w));
  if (unknown.length)
    return missing(
      `Para consultar comisiones necesito identificar «${unknown.join(" ")}». Indica el nombre del vendedor o el período.`,
    );
  if (pending && !paid && (period.from || period.to))
    return missing(
      "El saldo disponible es el actual; no hay instantáneas de deuda por fecha. Consulta los abonos del período o el saldo pendiente actual.",
    );
  const report = commissionHistory(
    d,
    period.from,
    period.to,
    sellers[0]?.id,
    /historicas?|atrasadas?/.test(q) ? "historical" : /proyectos?/.test(q) ? "project" : undefined,
  );
  const accounts = report.accounts.filter((a) => a.pending > 0);
  const rows = paid
    ? report.rows.map((r) => [
        r.seller,
        r.project,
        r.date || "Sin fecha",
        money(r.amount),
        r.pending == null ? "No disponible" : money(r.pending),
      ])
    : accounts.map((a) => [
        d.sellers.find((s) => s.id === a.sellerId)?.name || "Sin vendedor",
        a.label,
        money(a.generated),
        money(a.paid),
        money(a.pending),
      ]);
  const total = paid ? report.total : commissionMoney(accounts.reduce((s, a) => s + a.pending, 0));
  const label = paid ? "Abonos de comisiones" : "Comisiones pendientes actuales";
  const warning =
    paid && report.undated
      ? ` Hay ${money(report.undated)} en abonos históricos sin fecha; ${period.from ? "no se incluyen en este período" : "se incluyen identificados como sin fecha"}.`
      : "";
  if (!rows.length)
    return missing(
      `No se encontraron ${paid ? "abonos de comisiones" : "comisiones pendientes"} para ${sellers[0]?.name || "los vendedores"}${period.from ? ` del ${period.from} al ${period.to}` : ""}.${warning}`,
    );
  return {
    kind: "records",
    text: `${label}${sellers[0] ? " · " + sellers[0].name : ""}${period.from ? ` · ${period.from} al ${period.to}` : ""}: ${money(total)}.${warning} Los saldos son actuales y no se suman por cada abono.`,
    sources: [
      {
        id: "commissions:history",
        module: "Vendedores y comisiones",
        title: label,
        href: "/vendedores",
        text: "",
        searchText: "",
        tables: [
          {
            columns: paid
              ? [
                  "Vendedor",
                  "Proyecto / obra",
                  "Fecha del abono",
                  "Abono",
                  "Saldo actual de comisión",
                ]
              : [
                  "Vendedor",
                  "Proyecto / obra",
                  "Comisión total",
                  "Abonado acumulado",
                  "Saldo pendiente",
                ],
            rows,
          },
        ],
      },
    ],
  };
}

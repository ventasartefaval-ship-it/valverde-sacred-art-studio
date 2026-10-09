import { normalize } from "./knowledge";
import { financialPeriod, localToday } from "./financial-query";
import { loanBalance, loanMovements, type LoanData } from "../loans";
import { commissionCurrency as money } from "../commissions";
import type { Answer } from "./assistant";
export function isLoanQuestion(question: string) {
  const q = normalize(question);
  return /prestamo|\bdevuelto\b|\bdevolvi\b|a quien le debo dinero|quienes me deben dinero/.test(q);
}
export function loanAnswer(question: string, data: LoanData, today = localToday()): Answer {
  const q = normalize(question).replace(/[¿?!.;,]/g, " ");
  const period = financialPeriod(q, today);
  const missing = (text: string): Answer => ({ kind: "missing", text, sources: [] });
  if (period.error) return missing(period.error);
  const returned = /devuelto|devolvi|devoluciones/.test(q);
  const collected = /recuperado|cobrado|cobre|cobros/.test(q);
  const paid = returned || collected || /abonos|pagos|pague|pagado|movimientos/.test(q);
  const direction =
    returned || /\bdebo\b|devolver|recibidos/.test(q)
      ? "received"
      : collected || /me deben|cobrar|otorgados/.test(q)
        ? "granted"
        : undefined;
  let rest = period.rest || "";
  const people = [...new Set(data.loans.map((l) => l.person))].filter((p) =>
    normalize(p)
      .split(/\s+/)
      .some((w) => w.length > 2 && rest.split(/\s+/).includes(w)),
  );
  if (people.length > 1)
    return missing("Coinciden varias personas. Especifica el nombre completo del préstamo.");
  if (people.length)
    for (const w of normalize(people[0]!).split(/\s+/))
      rest = rest
        .split(" ")
        .filter((t) => t !== w)
        .join(" ");
  const filler = new Set(
    "cuanto cuantos cuanta que quien quienes a le les me he yo mis mi los las el la de del por en al dinero prestamos prestamo debo deben pendiente pendientes todos todas dame muestrame muestra dime saber quiero tengo total devuelto devolvi devoluciones devolver recibido recibidos otorgado otorgados otorgue recuperado cobrado cobre cobros cobrar pagado pague pagos abonos movimientos con y nombres saldos esta este semana mes durante entre hasta desde".split(
      " ",
    ),
  );
  const unknown = rest.split(/\s+/).filter((w) => w && !filler.has(w));
  if (unknown.length)
    return missing(
      `Para consultar préstamos necesito aclarar «${unknown.join(" ")}». Indica la persona o el período.`,
    );
  const loans = data.loans.filter(
    (l) =>
      !l.voided &&
      (!direction || l.direction === direction) &&
      (!people.length || l.person === people[0]),
  );
  if (!paid && (period.from || period.to))
    return missing(
      "Puedo mostrar el saldo actual o los abonos del período. No hay un saldo histórico reconstruido para esa fecha.",
    );
  let rows: string[][];
  let total: number;
  if (paid) {
    const moves = loanMovements({ ...data, loans }, period.from, period.to).filter((m) =>
      m.id.startsWith("payment:"),
    );
    rows = moves.map((m) => [m.person, m.date, m.concept, m.part, money(m.amount)]);
    total = moves.reduce((s, m) => s + m.amount, 0);
  } else {
    const pending = loans.filter((l) => loanBalance(l, data.payments).pending > 0);
    rows = pending.map((l) => {
      const b = loanBalance(l, data.payments);
      return [
        l.person,
        l.direction === "received" ? "Por devolver" : "Por cobrar",
        money(b.principalPending),
        money(b.interestPending),
        money(b.pending),
      ];
    });
    total = pending.reduce((s, l) => s + loanBalance(l, data.payments).pending, 0);
  }
  if (!rows.length) return missing("No se encontraron registros de préstamos para esta consulta.");
  const title = paid
    ? "Abonos de préstamos"
    : direction === "received"
      ? "Préstamos pendientes por devolver"
      : direction === "granted"
        ? "Préstamos pendientes por cobrar"
        : "Préstamos pendientes (por devolver y por cobrar, sin compensar)";
  return {
    kind: "records",
    text: `${title}${period.from ? ` del ${period.from} al ${period.to}` : ""}: ${money(total)}. Capital e intereses se muestran separados.`,
    sources: [
      {
        id: "loans",
        module: "Flujo de Caja · Préstamos",
        title,
        href: "/flujo-caja",
        text: "",
        searchText: "",
        tables: [
          {
            columns: paid
              ? ["Persona", "Fecha", "Concepto", "Capital / intereses", "Importe"]
              : ["Persona", "Tipo", "Capital pendiente", "Intereses pendientes", "Saldo"],
            rows,
          },
        ],
      },
    ],
  };
}

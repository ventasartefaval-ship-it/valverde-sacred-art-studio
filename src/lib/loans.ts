import { commissionMoney as round } from "./commissions";
export interface Loan {
  id: string;
  direction: "received" | "granted";
  person: string;
  date: string;
  principal: number;
  interest: number;
  concept: string;
  due_date: string | null;
  voided: boolean;
  void_reason: string;
}
export interface LoanPayment {
  id: string;
  loan_id: string;
  date: string;
  principal: number;
  interest: number;
  note: string;
}
export interface LoanData {
  loans: Loan[];
  payments: LoanPayment[];
}
export function loanBalance(l: Loan, payments: LoanPayment[]) {
  const ps = payments.filter((p) => p.loan_id === l.id);
  const capital = round(ps.reduce((s, p) => s + p.principal, 0));
  const interest = round(ps.reduce((s, p) => s + p.interest, 0));
  return {
    capital,
    interest,
    paid: round(capital + interest),
    principalPending: round(l.principal - capital),
    interestPending: round(l.interest - interest),
    pending: l.voided ? 0 : round(l.principal + l.interest - capital - interest),
  };
}
export function loanSummary(d: LoanData) {
  const active = d.loans.filter((l) => !l.voided);
  return {
    payable: round(
      active
        .filter((l) => l.direction === "received")
        .reduce((s, l) => s + loanBalance(l, d.payments).pending, 0),
    ),
    receivable: round(
      active
        .filter((l) => l.direction === "granted")
        .reduce((s, l) => s + loanBalance(l, d.payments).pending, 0),
    ),
    active: active.filter((l) => loanBalance(l, d.payments).pending > 0).length,
    settled: active.filter((l) => loanBalance(l, d.payments).pending === 0).length,
  };
}
export function loanMovements(d: LoanData, from?: string, to?: string) {
  return d.loans
    .filter((l) => !l.voided)
    .flatMap((l) => [
      {
        id: `loan:${l.id}`,
        loanId: l.id,
        date: l.date,
        concept: `Préstamo ${l.direction === "received" ? "recibido" : "otorgado"} · ${l.person}`,
        kind: l.direction === "received" ? "Ingreso" : "Egreso",
        amount: l.principal,
        part: "Capital",
        person: l.person,
      },
      ...d.payments
        .filter((p) => p.loan_id === l.id)
        .flatMap((p) =>
          (["principal", "interest"] as const)
            .filter((k) => p[k] > 0)
            .map((k) => ({
              id: `payment:${p.id}:${k}`,
              loanId: l.id,
              date: p.date,
              concept: `${l.direction === "received" ? "Devolución" : "Cobro"} préstamo · ${l.person}`,
              kind: l.direction === "received" ? "Egreso" : "Ingreso",
              amount: p[k],
              part: k === "principal" ? "Capital" : "Intereses",
              person: l.person,
            })),
        ),
    ])
    .filter((m) => (!from || m.date >= from) && (!to || m.date <= to))
    .sort((a, b) => b.date.localeCompare(a.date));
}

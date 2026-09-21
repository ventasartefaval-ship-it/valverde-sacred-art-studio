import type { CommissionPayment, CommissionStatus, Project, Seller } from "./types";

/** Dinero efectivamente cobrado de una obra. */
export function collectedOf(p: Project) {
  return p.payments?.length ? p.payments.reduce((s, x) => s + x.amount, 0) : p.advance || 0;
}

/** Porcentaje de comisión aplicable a una obra (pactado en la obra o el del vendedor). */
export function rateOf(p: Project, sellers: Seller[]) {
  if (typeof p.commissionRate === "number") return p.commissionRate;
  const seller = sellers.find((s) => s.id === p.sellerId);
  return seller?.commissionRate ?? 0;
}

/**
 * REGLA ESTRICTA: la comisión se genera únicamente sobre el dinero cobrado,
 * nunca sobre el saldo pendiente.
 */
export function commissionGenerated(p: Project, sellers: Seller[]) {
  return (collectedOf(p) * rateOf(p, sellers)) / 100;
}

export function commissionPaid(projectId: string, payments: CommissionPayment[]) {
  return payments.filter((x) => x.projectId === projectId).reduce((s, x) => s + x.amount, 0);
}

export function commissionStatus(generated: number, paid: number): CommissionStatus {
  if (generated <= 0 || paid <= 0) return generated > 0 ? "Pendiente" : "Pendiente";
  if (paid + 0.5 >= generated) return "Pagada";
  return "Parcialmente pagada";
}

export interface SellerReport {
  seller: Seller;
  projects: Project[];
  sales: number;
  collected: number;
  generated: number;
  paid: number;
  pending: number;
  status: CommissionStatus;
}

export function sellerReport(
  seller: Seller,
  projects: Project[],
  payments: CommissionPayment[],
  sellers: Seller[],
): SellerReport {
  const own = projects.filter((p) => p.sellerId === seller.id);
  const generated = own.reduce((s, p) => s + commissionGenerated(p, sellers), 0);
  const paid = own.reduce((s, p) => s + commissionPaid(p.id, payments), 0);
  return {
    seller,
    projects: own,
    sales: own.reduce((s, p) => s + p.price, 0),
    collected: own.reduce((s, p) => s + collectedOf(p), 0),
    generated,
    paid,
    pending: Math.max(generated - paid, 0),
    status: commissionStatus(generated, paid),
  };
}

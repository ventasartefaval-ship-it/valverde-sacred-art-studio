import { projectCommissionCosts, type CommissionCostData } from "./project-costs";
import type {
  CommissionPayment,
  CommissionStatus,
  HistoricalCommission,
  Project,
  Seller,
} from "./types";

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

/** Proyectos previos: cobros. Proyectos nuevos: ganancia antes de comisión. */
export function commissionGenerated(p: Project, sellers: Seller[], costs?: CommissionCostData) {
  if (p.commissionBasis !== "profit") return (collectedOf(p) * rateOf(p, sellers)) / 100;
  if (!costs)
    throw new Error("Faltan los costos del proyecto para calcular la comisión sobre utilidad.");
  const realCosts = projectCommissionCosts(p, costs);
  if (realCosts.pendingCosts) return 0;
  const profit = Math.max(p.price - realCosts.amount, 0);
  return commissionMoney((profit * rateOf(p, sellers)) / 100);
}

export function commissionPaid(projectId: string, payments: CommissionPayment[]) {
  return payments
    .filter((x) => !x.historicalCommissionId && x.projectId === projectId)
    .reduce((s, x) => s + x.amount, 0);
}

export const commissionCents = (amount: number) => Math.round((amount + Number.EPSILON) * 100);
export const commissionMoney = (amount: number) => commissionCents(amount) / 100;
export const commissionCurrency = (amount: number) =>
  new Intl.NumberFormat("es-EC", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
export function commissionStatus(generated: number, paid: number): CommissionStatus {
  if (commissionCents(generated) <= 0) return "Pendiente";
  if (commissionCents(generated) > 0 && commissionCents(paid) >= commissionCents(generated))
    return "Pagada";
  return commissionCents(paid) > 0 ? "Parcialmente pagada" : "Pendiente";
}
export interface CommissionAccount {
  key: string;
  sellerId: string;
  projectId: string;
  historicalCommissionId: string;
  label: string;
  generated: number;
  paid: number;
  pending: number;
  status: CommissionStatus;
}
export function commissionAccounts(
  projects: Project[],
  payments: CommissionPayment[],
  sellers: Seller[],
  historical: HistoricalCommission[] = [],
  costs?: CommissionCostData,
): CommissionAccount[] {
  const balance = (generated: number, paid: number) => ({
    generated: commissionMoney(generated),
    paid: commissionMoney(paid),
    pending: Math.max(commissionCents(generated) - commissionCents(paid), 0) / 100,
    status: commissionStatus(generated, paid),
  });
  return [
    ...projects.map((p) => ({
      key: `project:${p.id}`,
      sellerId: p.sellerId || "",
      projectId: p.id,
      historicalCommissionId: "",
      label: p.name,
      ...balance(commissionGenerated(p, sellers, costs), commissionPaid(p.id, payments)),
    })),
    ...historical.map((h) => ({
      key: `historical:${h.id}`,
      sellerId: h.sellerId,
      projectId: "",
      historicalCommissionId: h.id,
      label: h.workReference || `Comisión histórica · ${h.generatedOn}`,
      ...balance(
        h.total,
        h.openingPaid +
          payments
            .filter((p) => p.historicalCommissionId === h.id)
            .reduce((sum, p) => sum + p.amount, 0),
      ),
    })),
  ];
}
export function commissionTotals(accounts: CommissionAccount[]) {
  return accounts.reduce(
    (t, a) => ({
      generated: commissionMoney(t.generated + a.generated),
      paid: commissionMoney(t.paid + a.paid),
      pending: commissionMoney(t.pending + a.pending),
    }),
    { generated: 0, paid: 0, pending: 0 },
  );
}
export function validCommissionDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number(value.slice(0, 4)) > 0 &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
function validAmount(amount: number) {
  return Number.isFinite(amount) && Math.abs(amount * 100 - commissionCents(amount)) < 0.000001;
}
export function validateHistoricalCommission(
  h: HistoricalCommission,
  projects: Project[],
  sellers: Seller[],
  costs?: CommissionCostData,
) {
  if (!sellers.some((s) => s.id === h.sellerId)) return "Seleccione un vendedor.";
  if (!validCommissionDate(h.generatedOn)) return "Indique una fecha de generación válida.";
  if (!validAmount(h.total) || h.total <= 0)
    return "El monto total debe ser positivo y tener como máximo dos decimales.";
  if (
    !validAmount(h.openingPaid) ||
    h.openingPaid < 0 ||
    commissionCents(h.openingPaid) > commissionCents(h.total)
  )
    return "Los abonos previos deben estar entre cero y el monto total.";
  if (h.projectId) {
    const project = projects.find((p) => p.id === h.projectId);
    if (!project) return "El proyecto seleccionado ya no está disponible.";
    if (
      project.sellerId === h.sellerId &&
      commissionCents(commissionGenerated(project, sellers, costs)) > 0
    )
      return "Esta obra ya genera una comisión automática para este vendedor. Use Pagar comisión sobre esa obra para no registrarla dos veces.";
  }
  return null;
}
export function validateCommissionPayment(p: CommissionPayment, accounts: CommissionAccount[]) {
  const account = accounts.find(
    (a) =>
      a.key ===
      (p.historicalCommissionId
        ? `historical:${p.historicalCommissionId}`
        : `project:${p.projectId}`),
  );
  if (!account || account.sellerId !== p.sellerId || (p.historicalCommissionId && p.projectId))
    return "Seleccione una comisión correspondiente al vendedor.";
  if (!validCommissionDate(p.date)) return "Indique una fecha de pago válida.";
  if (!validAmount(p.amount) || p.amount <= 0)
    return "El pago debe ser positivo y tener como máximo dos decimales.";
  if (commissionCents(p.amount) > commissionCents(account.pending))
    return "El pago supera el saldo pendiente. Actualice los datos y revise el monto.";
  return null;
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
  historical: HistoricalCommission[] = [],
  costs?: CommissionCostData,
): SellerReport {
  const own = projects.filter((p) => p.sellerId === seller.id);
  const { generated, paid, pending } = commissionTotals(
    commissionAccounts(projects, payments, sellers, historical, costs).filter(
      (a) => a.sellerId === seller.id,
    ),
  );
  return {
    seller,
    projects: own,
    sales: own.reduce((s, p) => s + p.price, 0),
    collected: own.reduce((s, p) => s + collectedOf(p), 0),
    generated,
    paid,
    pending,
    status: commissionStatus(generated, generated - pending),
  };
}

export function commissionToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

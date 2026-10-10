import type { Project } from "./types";
import { commissionMoney } from "./commissions";
export function monthLabel(month: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ? new Intl.DateTimeFormat("es-EC", {
        month: "long",
        year: "numeric",
        timeZone: "America/Guayaquil",
      }).format(new Date(`${month}-15T12:00:00Z`))
    : "Mes no seleccionado";
}
export function deliveryDate(p: Project) {
  return p.promisedDate?.trim() || p.dueDate || "";
}
export function monthlyDeliveries(projects: Project[], month: string, today: string) {
  const confirmed = projects;
  const rows = confirmed
    .filter(
      (p) =>
        /^\d{4}-\d{2}$/.test(month) &&
        (p.promisedDate?.slice(0, 7) === month || p.dueDate?.slice(0, 7) === month),
    )
    .sort(
      (a, b) =>
        (a.promisedDate?.startsWith(month) ? a.promisedDate : a.dueDate).localeCompare(
          b.promisedDate?.startsWith(month) ? b.promisedDate : b.dueDate,
        ) || a.name.localeCompare(b.name),
    );
  return {
    rows,
    pending: rows.filter((p) => p.status !== "Entregado").length,
    delivered: rows.filter((p) => p.status === "Entregado").length,
    overdue: rows.filter((p) => p.status !== "Entregado" && deliveryDate(p) < today).length,
    undated: confirmed.filter((p) => !deliveryDate(p) && p.status !== "Entregado"),
  };
}
export interface SaleDate {
  project_id: string;
  sale_date: string;
}
export interface SalesTarget {
  month: string;
  amount: number;
}
export function monthlySales(
  projects: Project[],
  dates: SaleDate[],
  month: string,
  target?: number,
) {
  const confirmed = projects;
  const byId = new Map(dates.map((d) => [d.project_id, d.sale_date]));
  const rows = confirmed.filter((p) => byId.get(p.id)?.slice(0, 7) === month);
  const sold = commissionMoney(rows.reduce((sum, p) => sum + p.price, 0));
  return {
    rows,
    sold,
    remaining: target == null ? null : commissionMoney(Math.max(target - sold, 0)),
    percent: target && target > 0 ? (sold / target) * 100 : null,
    undated: confirmed.filter((p) => !byId.get(p.id)),
  };
}
/** 50 días calendario transcurridos después de la fecha real de venta. */
export function proposedDelivery(saleDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(saleDate)) return "";
  const d = new Date(`${saleDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== saleDate) return "";
  d.setUTCDate(d.getUTCDate() + 50);
  return d.toISOString().slice(0, 10);
}

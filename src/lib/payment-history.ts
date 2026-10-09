import type { StoreData } from "./supabase-repo";
import {
  financialPeriod,
  localToday,
  queryFinancial,
  supplierPaymentSummary,
} from "./valverde/financial-query";
export type PaymentPeriod = "Hoy" | "Esta semana" | "Este mes" | "Personalizado";
export function paymentPeriod(
  period: PaymentPeriod,
  start = "",
  end = "",
  today = localToday(),
): ReturnType<typeof financialPeriod> {
  if (period !== "Personalizado") return financialPeriod(period.toLowerCase(), today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end))
    return { rest: "", error: "Selecciona la fecha inicial y final." };
  return financialPeriod(`${start} ${end}`, today);
}
export function paymentHistory(data: StoreData, from: string, to: string) {
  const result = queryFinancial(data, { metric: "paid", from, to });
  const accounts = new Map(data.purchases.map((p) => [p.id, p]));
  const suppliers = supplierPaymentSummary(data, result.rows);
  const historical = (data.supplierPayments || []).filter((e) => !e.date);
  return {
    ...result,
    rows: [...result.rows].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)),
    suppliers,
    historical: historical.map((e) => ({
      id: e.id,
      name:
        data.suppliers.find((s) => s.id === accounts.get(e.purchaseId)?.supplierId)?.name ||
        "Sin proveedor",
      amount: e.amount,
      concept: accounts.get(e.purchaseId)?.concept || "",
      kind: e.kind,
      correctedAmount: e.correctedAmount,
    })),
    historicalOriginalTotal:
      historical
        .filter((e) => e.kind === "historical")
        .reduce((sum, e) => sum + Math.round(e.amount * 100), 0) / 100,
    historicalAdjustmentTotal:
      historical
        .filter((e) => e.kind !== "historical")
        .reduce((sum, e) => sum + Math.round(e.amount * 100), 0) / 100,
    historicalTotal: historical.reduce((sum, e) => sum + Math.round(e.amount * 100), 0) / 100,
    pendingTotal: suppliers.reduce((sum, s) => sum + Math.round(s.pending * 100), 0) / 100,
  };
}

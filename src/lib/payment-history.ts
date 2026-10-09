import type { StoreData } from "./supabase-repo";
import { financialPeriod, localToday, queryFinancial } from "./valverde/financial-query";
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
  const entries = new Map((data.supplierPayments || []).map((e) => [e.id, e]));
  const supplierIds = new Set(
    result.rows
      .map((r) => accounts.get(entries.get(r.id)?.purchaseId || "")?.supplierId)
      .filter((id): id is string => !!id),
  );
  const suppliers = [...supplierIds].map((id) => {
    const paid = queryFinancial(data, { metric: "paid", supplierId: id, from, to });
    const pending =
      data.purchases
        .filter((p) => p.supplierId === id)
        .reduce(
          (sum, p) => sum + Math.max(0, Math.round(p.total * 100) - Math.round(p.paid * 100)),
          0,
        ) / 100;
    return {
      id,
      name: data.suppliers.find((s) => s.id === id)?.name || "Sin proveedor",
      paid: paid.total,
      pending,
    };
  });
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

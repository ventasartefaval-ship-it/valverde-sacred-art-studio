import type { StoreData } from "./supabase-repo";
import { commissionAccounts, commissionMoney } from "./commissions";
export function commissionHistory(
  d: StoreData,
  from?: string,
  to?: string,
  sellerId?: string,
  kind?: "historical" | "project",
) {
  const accounts = commissionAccounts(
    d.projects,
    d.commissionPayments,
    d.sellers,
    d.historicalCommissions,
    d,
  ).filter(
    (a) =>
      (!sellerId || a.sellerId === sellerId) &&
      (!kind || (kind === "historical" ? !!a.historicalCommissionId : !a.historicalCommissionId)),
  );
  const rows = d.commissionPayments
    .filter(
      (p) =>
        (!sellerId || p.sellerId === sellerId) &&
        (!kind ||
          (kind === "historical" ? !!p.historicalCommissionId : !p.historicalCommissionId)) &&
        (!(from || to) || (!!p.date && (!from || p.date >= from) && (!to || p.date <= to))),
    )
    .map((p) => {
      const a = accounts.find((a) =>
        p.historicalCommissionId
          ? a.historicalCommissionId === p.historicalCommissionId
          : a.projectId === p.projectId && !a.historicalCommissionId,
      );
      return {
        id: p.id,
        seller: d.sellers.find((s) => s.id === p.sellerId)?.name || "Vendedor no disponible",
        project: a?.label || "Origen no disponible",
        date: p.date || "",
        amount: p.amount,
        generated: a?.generated,
        pending: a?.pending,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!from && !to)
    for (const h of d.historicalCommissions.filter(
      (h) => h.openingPaid > 0 && kind !== "project" && (!sellerId || h.sellerId === sellerId),
    )) {
      const a = accounts.find((a) => a.historicalCommissionId === h.id);
      rows.push({
        id: `opening:${h.id}`,
        seller: d.sellers.find((s) => s.id === h.sellerId)?.name || "Vendedor no disponible",
        project: a?.label || h.workReference,
        date: "",
        amount: h.openingPaid,
        generated: a?.generated,
        pending: a?.pending,
      });
    }
  return {
    accounts,
    rows,
    total: commissionMoney(rows.reduce((sum, r) => sum + r.amount, 0)),
    undated: commissionMoney(
      d.historicalCommissions
        .filter((h) => kind !== "project" && (!sellerId || h.sellerId === sellerId))
        .reduce((sum, h) => sum + h.openingPaid, 0) +
        d.commissionPayments
          .filter(
            (p) =>
              !p.date &&
              (!sellerId || p.sellerId === sellerId) &&
              (!kind ||
                (kind === "historical" ? !!p.historicalCommissionId : !p.historicalCommissionId)),
          )
          .reduce((sum, p) => sum + p.amount, 0),
    ),
  };
}

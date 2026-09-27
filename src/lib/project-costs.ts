import type { Expense, LaborEntry, Mold, Project } from "./types";

export interface CommissionCostData {
  expenses: Expense[];
  laborEntries: LaborEntry[];
  molds: Mold[];
}
/** Costos de producción usados por Rentabilidad, antes de la comisión comercial. */
export function projectProductionCosts(p: Project, data: CommissionCostData) {
  const materials = data.expenses
    .filter((e) => e.projectId === p.id)
    .reduce((s, e) => s + e.amount, 0);
  const labor = data.laborEntries
    .filter((e) => e.projectId === p.id)
    .reduce((s, e) => s + e.amount, 0);
  const mold = data.molds.find((m) => m.id === p.moldId);
  const moldShare = mold && mold.estimatedCopies > 0 ? mold.cost / mold.estimatedCopies : 0;
  const indirect = (materials + labor) * 0.12;
  return {
    materials,
    labor,
    moldShare,
    indirect,
    production: materials + labor + moldShare + indirect,
  };
}

/** Comisión exclusivamente sobre costos reales; no aplica estimados ni indirectos automáticos. */
export function projectCommissionCosts(p: Project, data: CommissionCostData) {
  const actual = projectProductionCosts(p, data);
  const hasActual =
    data.expenses.some((e) => e.projectId === p.id) ||
    data.laborEntries.some((e) => e.projectId === p.id) ||
    actual.moldShare > 0;
  return { amount: actual.materials + actual.labor + actual.moldShare, pendingCosts: !hasActual };
}

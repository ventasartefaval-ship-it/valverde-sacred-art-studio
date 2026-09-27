import { quoteMath, VALVERDE_MULTIPLIER } from "./quote";
import type { Quote } from "./types";

const nonnegative = (value: number | undefined) =>
  Number.isFinite(value) && (value ?? 0) >= 0 ? (value ?? 0) : 0;

/** Resumen exclusivo del Cotizador; no cambia los cálculos de otros módulos. */
export function quoteSummary(quote: Quote) {
  const multiplier =
    Number.isFinite(quote.multiplier) && quote.multiplier > 0
      ? quote.multiplier
      : VALVERDE_MULTIPLIER;
  const q = {
    ...quote,
    materialsCost: nonnegative(quote.materialsCost),
    laborCost: nonnegative(quote.laborCost),
    moldCost: nonnegative(quote.moldCost),
    otherCost: nonnegative(quote.otherCost),
    indirectPercent: nonnegative(quote.indirectPercent),
    commissionPercent: Math.min(nonnegative(quote.commissionPercent), 60),
    advancePercent: Math.min(nonnegative(quote.advancePercent), 100),
    manualPrice:
      quote.manualPrice != null && Number.isFinite(quote.manualPrice) && quote.manualPrice > 0
        ? quote.manualPrice
        : null,
    multiplier,
  };
  return { ...quoteMath(q), multiplier };
}

export function quoteCurrency(value: number) {
  return new Intl.NumberFormat("es-EC", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0);
}

export function validateQuoteNumbers(q: Quote): string | null {
  const costs = [q.materialsCost, q.laborCost, q.moldCost, q.otherCost];
  if (costs.some((n) => !Number.isFinite(n) || n < 0))
    return "Los costos deben ser números mayores o iguales a cero.";
  if (!Number.isFinite(q.indirectPercent) || q.indirectPercent < 0)
    return "Los gastos indirectos no pueden ser negativos.";
  if (!Number.isFinite(q.multiplier) || q.multiplier <= 0)
    return "El multiplicador debe ser mayor a cero.";
  const commission = q.commissionPercent ?? 0;
  if (!Number.isFinite(commission) || commission < 0 || commission > 60)
    return "La comisión debe estar entre 0% y 60%.";
  if (!Number.isFinite(q.advancePercent) || q.advancePercent < 0 || q.advancePercent > 100)
    return "El anticipo debe estar entre 0% y 100%.";
  if (q.manualPrice != null && (!Number.isFinite(q.manualPrice) || q.manualPrice <= 0))
    return "El precio manual debe ser mayor a cero; deje el campo vacío para usar el sugerido.";
  if (
    Object.values(quoteSummary(q)).some(
      (value) => typeof value === "number" && !Number.isFinite(value),
    )
  )
    return "Los valores ingresados son demasiado grandes. Revise los importes.";
  return null;
}

import type { Quote } from "./types";

export const MULTIPLIERS = [2, 2.5, 3, 3.5, 4];

/** Regla Valverde: precio recomendado = costo real × 3 (markup 200%, margen ~66,7%). */
export const VALVERDE_MULTIPLIER = 3;

/** Piso de rentabilidad del taller. */
export const MIN_MULTIPLIER = 1.5;

export interface QuoteMath {
  directCost: number;
  indirectCost: number;
  realCost: number;
  commissionPercent: number;
  commissionCost: number;
  totalCost: number;
  minPrice: number;
  recommendedPrice: number;
  finalPrice: number;
  profit: number;
  markup: number;
  margin: number;
  advance: number;
  balance: number;
  belowMinimum: boolean;
}

export function quoteMath(q: Quote): QuoteMath {
  const directCost =
    (q.materialsCost || 0) + (q.laborCost || 0) + (q.moldCost || 0) + (q.otherCost || 0);
  const indirectCost = directCost * ((q.indirectPercent || 0) / 100);
  const realCost = directCost + indirectCost;

  const commissionPercent = Math.min(Math.max(q.commissionPercent ?? 0, 0), 60);
  const c = commissionPercent / 100;
  /** La comisión se incorpora antes de recomendar el precio para proteger el margen del taller. */
  const grossUp = 1 / (1 - c);

  const minPrice = realCost * MIN_MULTIPLIER * grossUp;
  const recommendedPrice = realCost * (q.multiplier || VALVERDE_MULTIPLIER) * grossUp;
  const finalPrice = q.manualPrice && q.manualPrice > 0 ? q.manualPrice : recommendedPrice;

  const commissionCost = finalPrice * c;
  const totalCost = realCost + commissionCost;
  const profit = finalPrice - totalCost;
  const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;
  const margin = finalPrice > 0 ? (profit / finalPrice) * 100 : 0;
  const advance = finalPrice * ((q.advancePercent || 0) / 100);

  return {
    directCost,
    indirectCost,
    realCost,
    commissionPercent,
    commissionCost,
    totalCost,
    minPrice,
    recommendedPrice,
    finalPrice,
    profit,
    markup,
    margin,
    advance,
    balance: finalPrice - advance,
    belowMinimum: finalPrice > 0 && finalPrice < minPrice,
  };
}

export function percent(value: number) {
  return `${value.toFixed(1)}%`;
}

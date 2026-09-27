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
  grossProfit: number;
  basePrice: number;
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
  const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const directCost = money(
    (q.materialsCost || 0) + (q.laborCost || 0) + (q.moldCost || 0) + (q.otherCost || 0),
  );
  const indirectCost = money(directCost * ((q.indirectPercent || 0) / 100));
  const realCost = money(directCost + indirectCost);

  const commissionPercent = Math.min(Math.max(q.commissionPercent ?? 0, 0), 60);
  const c = commissionPercent / 100;
  // El sugerido conserva la utilidad objetivo después de comisión, aplicada solo a utilidad.
  const basePrice = money(realCost * (q.multiplier || VALVERDE_MULTIPLIER));
  const protectProfit = (base: number) =>
    money(base <= realCost ? base : realCost + (base - realCost) / (1 - c));
  const minPrice = protectProfit(realCost * MIN_MULTIPLIER);
  const recommendedPrice = protectProfit(basePrice);
  const finalPrice = q.manualPrice && q.manualPrice > 0 ? money(q.manualPrice) : recommendedPrice;
  const grossProfit = money(finalPrice - realCost);
  const commissionCost = money(Math.max(grossProfit, 0) * c);
  const totalCost = money(realCost + commissionCost);
  const profit = money(grossProfit - commissionCost);
  const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;
  const margin = finalPrice > 0 ? (profit / finalPrice) * 100 : 0;
  const advance = money(finalPrice * ((q.advancePercent || 0) / 100));

  return {
    directCost,
    indirectCost,
    realCost,
    commissionPercent,
    commissionCost,
    grossProfit,
    basePrice,
    totalCost,
    minPrice,
    recommendedPrice,
    finalPrice,
    profit,
    markup,
    margin,
    advance,
    balance: money(finalPrice - advance),
    belowMinimum: finalPrice > 0 && finalPrice < minPrice,
  };
}

export function percent(value: number) {
  return `${value.toFixed(1)}%`;
}

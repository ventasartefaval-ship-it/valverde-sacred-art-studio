export const SALES_ORIGINS = [
  "Sin especificar",
  "Publicidad",
  "Visita",
  "Referido",
  "Otro",
] as const;
export type SalesOrigin = (typeof SALES_ORIGINS)[number];
export interface SalesAttribution {
  salesOrigin?: SalesOrigin;
  salesOriginDetail?: string;
}
export function salesOriginSummary(projects: (SalesAttribution & { price: number })[]) {
  return SALES_ORIGINS.map((origin) => {
    const rows = projects.filter((p) => (p.salesOrigin || "Sin especificar") === origin);
    return {
      origin,
      count: rows.length,
      total: rows.reduce((sum, p) => sum + Math.round(p.price * 100), 0) / 100,
    };
  });
}

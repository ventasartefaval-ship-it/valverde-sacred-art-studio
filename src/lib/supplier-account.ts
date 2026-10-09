import type { Purchase } from "./types";
export function supplierBalance(p: Purchase) {
  return p.cancelledAt
    ? 0
    : Math.max(0, Math.round(p.total * 100) - Math.round(p.paid * 100)) / 100;
}

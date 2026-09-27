import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cache = new Map();
function load(path) {
  if (cache.has(path)) return cache.get(path).exports;
  const module = { exports: {} };
  cache.set(path, module);
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const require = (id) => {
    if (id === "react") return { createContext: () => ({}) };
    if (id === "react/jsx-runtime") return {};
    if (id === "sonner") return { toast: {} };
    if (id === "@/integrations/supabase/client") return { supabase: {} };
    if (/\.(jpg|png)$/.test(id)) return id;
    const base = id.startsWith("@/")
      ? resolve(root, "src", id.slice(2))
      : resolve(dirname(path), id);
    return load(existsSync(`${base}.ts`) ? `${base}.ts` : `${base}.tsx`);
  };
  vm.runInNewContext(
    code,
    { module, exports: module.exports, require, console },
    { filename: path },
  );
  return module.exports;
}
const { cashFlow } = load(resolve(root, "src/lib/store.tsx"));
const seller = { id: "s", name: "Prueba", commissionRate: 10 };
const historical = {
  id: "h",
  sellerId: "s",
  clientId: "",
  projectId: "",
  clientReference: "",
  workReference: "",
  generatedOn: "2020-01-01",
  total: 100,
  openingPaid: 20,
  notes: "",
};
const range = { from: "2026-09-01", to: "2026-09-30" };
test("abonos históricos sin fecha no se registran como caja del mes", () => {
  const flow = cashFlow(range, [], [], [], [seller], [historical]);
  assert.equal(flow.paidCommissions, 0);
  assert.equal(flow.paidOut, 0);
  assert.equal(flow.pendingCommissions, 80);
  assert.equal(flow.entries.length, 0);
});
test("un pago nuevo se contabiliza una sola vez y reduce el saldo histórico", () => {
  const payment = {
    id: "pay",
    sellerId: "s",
    projectId: "",
    historicalCommissionId: "h",
    date: "2026-09-26",
    amount: 30,
  };
  const flow = cashFlow(range, [], [], [payment], [seller], [historical]);
  assert.equal(flow.paidCommissions, 30);
  assert.equal(flow.paidOut, 30);
  assert.equal(flow.net, -30);
  assert.equal(flow.pendingCommissions, 50);
  assert.equal(flow.entries.length, 1);
});
test("pago fuera del período reduce deuda pero no afecta caja del período", () => {
  const payment = {
    id: "pay",
    sellerId: "s",
    projectId: "",
    historicalCommissionId: "h",
    date: "2026-08-26",
    amount: 30,
  };
  const flow = cashFlow(range, [], [], [payment], [seller], [historical]);
  assert.equal(flow.paidCommissions, 0);
  assert.equal(flow.pendingCommissions, 50);
});

test("Rentabilidad y caja comparten comisión sobre utilidad sin circularidad", () => {
  const { projectFinance } = load(resolve(root, "src/lib/store.tsx"));
  const p = {
    id: "p",
    sellerId: "s",
    moldId: "m",
    price: 1000,
    advance: 0,
    payments: [],
    commissionRate: 10,
    commissionBasis: "profit",
  };
  const costs = {
    expenses: [{ projectId: "p", amount: 200 }],
    laborEntries: [{ projectId: "p", amount: 100 }],
    molds: [{ id: "m", cost: 640, estimatedCopies: 10 }],
  };
  const finance = projectFinance(p, costs.expenses, costs.molds, costs.laborEntries, [seller]);
  assert.equal(finance.grossProfit, 600);
  assert.equal(finance.commission, 63.6);
  assert.equal(finance.netProfit, 536.4);
  const flow = cashFlow(range, [p], [], [], [seller], [historical], costs);
  assert.equal(flow.pendingCommissions, 143.6);
  assert.equal(flow.paidCommissions, 0);
});

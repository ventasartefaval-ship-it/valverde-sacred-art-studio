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

const { tallerEvidence } = load(resolve(root, "src/lib/valverde/taller.ts"));
const { emptyData } = load(resolve(root, "src/lib/supabase-repo.ts"));
test("datos operativos: centavos, históricos independientes, pagos y costos reales", () => {
  const d = structuredClone(emptyData);
  d.sellers = [{ id: "s", name: "Chiara", commissionRate: 15 }];
  d.projects = [
    {
      id: "p",
      code: "PRO-1",
      name: "Letrero",
      sellerId: "s",
      price: 5200,
      advance: 0,
      payments: [],
      commissionBasis: "profit",
      commissionRate: 15,
      dueDate: "",
      status: "Presupuesto",
    },
  ];
  d.expenses = [{ id: "e", projectId: "p", amount: 810, concept: "Costos reales", date: "" }];
  d.historicalCommissions = [
    {
      id: "h",
      sellerId: "s",
      total: 100,
      openingPaid: 20,
      workReference: "Obra anterior",
      generatedOn: "2025-01-01",
    },
  ];
  d.commissionPayments = [
    {
      id: "pay",
      sellerId: "s",
      projectId: "",
      historicalCommissionId: "h",
      amount: 30,
      date: "2026-09-26",
      method: "Transferencia",
    },
  ];
  const rows = tallerEvidence(d, "2026-09-26");
  const seller = rows.find((r) => r.id === "seller:s");
  assert.match(seller.text, /658,50/);
  assert.match(seller.text, /Histórica manual/);
  assert.match(seller.text, /708,50/);
  assert.match(rows.find((r) => r.id === "summary:pagos").text, /30,00/);
  assert.doesNotMatch(rows.find((r) => r.id === "summary:pagos").text, /20,00/);
  assert.match(rows.find((r) => r.id === "commission:project:p").text, /4.390,00/);
  assert.match(rows.find((r) => r.id === "summary:pendientes").text, /POR COBRAR/);
});

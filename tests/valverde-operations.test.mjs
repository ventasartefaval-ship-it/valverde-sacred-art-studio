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

test("cuentas por cliente: acumula obras, no duplica anticipos y conserva sin asignar", () => {
  const { clientReceivables } = load(resolve(root, "src/lib/receivables.ts"));
  const projects = [
    { id: "1", clientId: "c", name: "Una", price: 100.5, advance: 20, payments: [] },
    {
      id: "2",
      clientId: "c",
      name: "Dos",
      price: 200,
      advance: 50,
      payments: [{ amount: 50 }, { amount: 25 }],
    },
    { id: "3", clientId: "d", name: "Pagada", price: 10, advance: 12, payments: [] },
    { id: "4", clientId: "", name: "Sin asignar", price: 40, advance: 0, payments: [] },
  ];
  const clients = [
    { id: "c", code: "CLI-1", name: "Ana" },
    { id: "d", name: "Ana" },
  ];
  const result = clientReceivables(projects, clients);
  assert.equal(result.rows.find((r) => r.id === "c").pending, 205.5);
  assert.equal(result.rows.find((r) => r.id === "c").collected, 95);
  assert.equal(result.rows.find((r) => r.id === "d").pending, 0);
  assert.equal(result.total, 245.5);
  const d = { ...structuredClone(emptyData), projects, clients };
  const records = tallerEvidence(d, "2026-09-27");
  assert.match(records.find((r) => r.id === "client:CLI-1").text, /205,50/);
  assert.match(records.find((r) => r.id === "summary:clientes-deudores").text, /245,50/);
});

test("subtotales por origen descuentan pagos parciales y abonos iniciales", () => {
  const d = structuredClone(emptyData);
  d.sellers = [{ id: "s", name: "Chiara", commissionRate: 10 }];
  d.projects = [
    {
      id: "p",
      name: "Proyecto uno",
      sellerId: "s",
      price: 1000,
      advance: 0,
      payments: [],
      commissionRate: 10,
      commissionBasis: "profit",
      dueDate: "",
    },
  ];
  d.expenses = [{ id: "e", projectId: "p", amount: 200, concept: "Costo", date: "" }];
  d.historicalCommissions = [
    {
      id: "h",
      sellerId: "s",
      total: 100,
      openingPaid: 20,
      workReference: "Obra antigua",
      generatedOn: "2025-01-01",
    },
  ];
  d.commissionPayments = [
    {
      id: "pay",
      sellerId: "s",
      historicalCommissionId: "h",
      amount: 30,
      date: "2026-09-27",
      method: "Efectivo",
    },
  ];
  const rows = tallerEvidence(d, "2026-09-27");
  const historical = rows.find(
    (r) => r.commissionGroup === "historical" && r.sellerName === "Chiara",
  );
  assert.match(historical.text, /pendiente.*50,00/);
  assert.doesNotMatch(historical.text, /Proyecto uno/);
  const projects = rows.find((r) => r.commissionGroup === "projects" && !r.sellerName);
  assert.match(projects.text, /80,00/);
  assert.doesNotMatch(projects.text, /Obra antigua/);
  assert.match(
    rows.find((r) => r.commissionGroup === "both" && !r.sellerName).text,
    /Total pendiente:.*130,00/,
  );
});

test("cuentas por pagar lista servicios y saldo después de abonos, excluye pagadas", () => {
  const d = structuredClone(emptyData);
  d.suppliers = [{ id: "s", name: "Contadora", company: "" }];
  d.purchases = [
    {
      id: "p1",
      supplierId: "s",
      concept: "Honorarios",
      total: 200,
      paid: 50,
      dueDate: "2026-09-01",
    },
    { id: "p2", supplierId: "s", concept: "Servicio saldado", total: 100, paid: 100, dueDate: "" },
  ];
  const row = tallerEvidence(d, "2026-09-27").find((r) => r.id === "summary:cuentas-pagar");
  assert.match(row.text, /150,00/);
  assert.match(row.text, /Contadora.*Honorarios/);
  assert.match(row.text, /Vencida/);
  assert.doesNotMatch(row.text, /Servicio saldado/);
  assert.match(
    tallerEvidence(emptyData, "2026-09-27").find((r) => r.id === row.id).text,
    /No hay cuentas pendientes/,
  );
});

test("tabla por proyecto muestra cobros reales y total sin obras saldadas", () => {
 const d = structuredClone(emptyData);
 d.clients = [{ id: "c", name: "Cliente de prueba" }];
 d.projects = [
 { id: "p", code: "PRO-1", name: "Obra pendiente", clientId: "c", price: 500, advance: 100, payments: [{ amount: 100, date: "" }], dueDate: "" },
 { id: "q", name: "Obra pagada", clientId: "c", price: 50, advance: 50, payments: [], dueDate: "" },
 ];
 const row = tallerEvidence(d, "2026-09-27").find(r => r.id === "summary:proyectos-por-cobrar");
 assert.equal(row.tables[0].rows.length, 2);
 assert.match(row.tables[0].rows[0][0], /Obra pendiente/);
 assert.equal(row.tables[0].rows[0][1], "Cliente de prueba");
 assert.match(row.tables[0].rows[0][4], /400,00/);
 assert.equal(row.tables[0].rows[1][0], "TOTAL");
 assert.match(row.tables[0].rows[1][4], /400,00/);
});

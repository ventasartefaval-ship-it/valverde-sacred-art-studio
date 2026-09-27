import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const costsModule = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync(resolve(root, "src/lib/project-costs.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { module: costsModule, exports: costsModule.exports },
);
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync(resolve(root, "src/lib/commissions.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { module, exports: module.exports, require: () => costsModule.exports },
);
const {
  commissionAccounts,
  commissionTotals,
  commissionGenerated,
  commissionPaid,
  commissionStatus,
  sellerReport,
  validateHistoricalCommission,
  validateCommissionPayment,
} = module.exports;
const seller = { id: "s1", name: "Vendedor de prueba", commissionRate: 10 };
const sellers = [seller, { ...seller, id: "s2" }];
const project = {
  id: "p1",
  sellerId: "s1",
  name: "Obra de prueba",
  price: 1000,
  advance: 500,
  payments: [],
  commissionRate: 10,
};
const history = {
  id: "h1",
  sellerId: "s1",
  clientId: "",
  projectId: "",
  clientReference: "",
  workReference: "Referencia de prueba",
  generatedOn: "2025-02-01",
  total: 100,
  openingPaid: 20,
  notes: "",
};
const pay = (amount, id = "pay1") => ({
  id,
  sellerId: "s1",
  projectId: "",
  historicalCommissionId: "h1",
  date: "2026-09-26",
  amount,
  method: "Transferencia",
  note: "",
});
const account = (payments) => commissionAccounts([], payments, sellers, [history])[0];

test("histórica sin proyecto ni cliente: saldo inicial sin crear pagos ficticios", () => {
  assert.equal(validateHistoricalCommission(history, [], sellers), null);
  const a = account([]);
  assert.equal(a.generated, 100);
  assert.equal(a.paid, 20);
  assert.equal(a.pending, 80);
  assert.equal(a.status, "Parcialmente pagada");
});
test("pagos parciales, último centavo y saldo cero", () => {
  const payments = [pay(30), pay(49.99, "pay2")];
  assert.equal(account(payments).pending, 0.01);
  assert.equal(account(payments).status, "Parcialmente pagada");
  payments.push(pay(0.01, "pay3"));
  assert.equal(account(payments).pending, 0);
  assert.equal(account(payments).paid, 100);
  assert.equal(account(payments).status, "Pagada");
});
test("eliminar un abono restablece exactamente el saldo", () => {
  const payments = [pay(30), pay(50, "pay2")];
  assert.equal(account(payments).pending, 0);
  assert.equal(account(payments.filter((p) => p.id !== "pay2")).pending, 50);
});
test("una referencia a obra no duplica el cálculo ni atribuye sus pagos al proyecto", () => {
  const h = { ...history, projectId: "p1" };
  const payments = [pay(30)];
  const accounts = commissionAccounts([project], payments, sellers, [h]);
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].generated, 50);
  assert.equal(accounts[0].paid, 0);
  assert.equal(accounts[1].generated, 100);
  assert.equal(accounts[1].paid, 50);
  assert.equal(commissionPaid("p1", payments), 0);
  assert.equal(commissionTotals(accounts).generated, 150);
});
test("bloquea importar una comisión ya calculada para la misma obra y vendedor", () => {
  assert.match(
    validateHistoricalCommission({ ...history, projectId: "p1" }, [project], sellers),
    /automática/,
  );
  assert.equal(
    validateHistoricalCommission(
      { ...history, projectId: "p1", sellerId: "s2" },
      [project],
      sellers,
    ),
    null,
  );
});
test("mantiene la fórmula automática sobre cobros y el porcentaje pactado", () => {
  assert.equal(commissionGenerated(project, sellers), 50);
  assert.equal(
    commissionGenerated({ ...project, payments: [{ amount: 200 }, { amount: 100 }] }, sellers),
    30,
  );
  assert.equal(commissionGenerated({ ...project, commissionRate: 15 }, sellers), 75);
});
test("total por vendedor suma históricos y actuales una sola vez", () => {
  const payments = [pay(30), { id: "auto", sellerId: "s1", projectId: "p1", amount: 10 }];
  const r = sellerReport(seller, [project], payments, sellers, [
    history,
    { ...history, id: "h2", sellerId: "s2", total: 999 },
  ]);
  assert.equal(r.generated, 150);
  assert.equal(r.paid, 60);
  assert.equal(r.pending, 90);
  assert.equal(r.sales, 1000);
});
test("un sobrepago antiguo no absorbe el saldo de otra comisión", () => {
  const r = sellerReport(
    seller,
    [project],
    [{ sellerId: "s1", projectId: "p1", amount: 200 }],
    sellers,
    [history],
  );
  assert.equal(r.pending, 80);
  assert.equal(r.status, "Parcialmente pagada");
});
test("rechaza abonos inválidos, importes no finitos y más de dos decimales", () => {
  for (const values of [
    { total: 0 },
    { total: NaN },
    { total: Infinity },
    { total: 1.001 },
    { openingPaid: -1 },
    { openingPaid: 101 },
    { openingPaid: NaN },
    { generatedOn: "2025-02-30" },
    { sellerId: "missing" },
  ])
    assert.ok(validateHistoricalCommission({ ...history, ...values }, [], sellers));
});
test("rechaza pago excesivo, vendedor incorrecto y doble origen", () => {
  const accounts = commissionAccounts([], [], sellers, [history]);
  assert.equal(validateCommissionPayment(pay(80), accounts), null);
  for (const p of [
    pay(80.01),
    pay(0),
    pay(-1),
    pay(NaN),
    pay(1.001),
    { ...pay(1), sellerId: "s2" },
    { ...pay(1), projectId: "p1" },
    { ...pay(1), date: "" },
  ])
    assert.ok(validateCommissionPayment(p, accounts));
});
test("ni 50 ni un centavo pendientes se marcan pagados", () => {
  assert.equal(commissionStatus(100, 99.5), "Parcialmente pagada");
  assert.equal(commissionStatus(100, 99.99), "Parcialmente pagada");
  assert.equal(commissionStatus(100, 100), "Pagada");
});

test("proyectos nuevos: utilidad antes de comisión, independiente de cobros", () => {
  const costs = {
    expenses: [
      { projectId: "p1", amount: 200 },
      { projectId: "otra", amount: 900 },
    ],
    laborEntries: [{ projectId: "p1", amount: 100 }],
    molds: [{ id: "m1", cost: 640, estimatedCopies: 10 }],
  };
  const p = { ...project, commissionBasis: "profit", moldId: "m1", advance: 0 };
  assert.equal(commissionGenerated(p, sellers, costs), 63.6);
  assert.equal(commissionGenerated({ ...p, advance: 800 }, sellers, costs), 63.6);
  assert.equal(commissionGenerated({ ...p, price: 300 }, sellers, costs), 0);
  assert.equal(commissionGenerated({ ...p, price: 1000.05 }, sellers, costs), 63.61);
  assert.equal(
    commissionGenerated({ ...project, commissionBasis: "collections" }, sellers, costs),
    50,
  );
  assert.throws(() => commissionGenerated(p, sellers), /Faltan los costos/);
  const accounts = commissionAccounts([p], [pay(30)], sellers, [history], costs);
  assert.equal(accounts.find((a) => a.historicalCommissionId === "h1")?.generated, 100);
  assert.equal(commissionTotals(accounts).generated, 163.6);
});

test("comisión ignora estimados y espera costos reales", () => {
  const p = { ...project, price: 5200, commissionBasis: "profit", estimatedCost: 1224 };
  const costs = { expenses: [], laborEntries: [], molds: [] };
  assert.equal(commissionGenerated(p, sellers, costs), 0);
  assert.equal(commissionGenerated({ ...p, commissionBasis: "collections" }, sellers, costs), 50);
  assert.equal(
    commissionGenerated(p, sellers, { ...costs, expenses: [{ projectId: "otra", amount: 1 }] }),
    0,
  );
  assert.equal(
    commissionGenerated(p, sellers, { ...costs, expenses: [{ projectId: p.id, amount: 1000 }] }),
    420,
  );
  assert.equal(
    commissionGenerated(p, sellers, {
      ...costs,
      laborEntries: [{ projectId: p.id, amount: 1000 }],
    }),
    420,
  );
  assert.equal(
    commissionGenerated(p, sellers, { ...costs, expenses: [{ projectId: p.id, amount: 0 }] }),
    520,
  );
  assert.equal(commissionGenerated({ ...p, estimatedCost: 6000 }, sellers, costs), 0);
  assert.equal(commissionGenerated({ ...p, estimatedCost: 0 }, sellers, costs), 0);
});

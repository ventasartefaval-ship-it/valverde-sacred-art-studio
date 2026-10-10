import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
function load(path) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { module, exports: module.exports, require: (id) => load(resolve(dirname(path), id + ".ts")) },
  );
  return module.exports;
}
const { monthlySales, monthlyDeliveries, deliveryDate } = load(
  resolve("src/lib/sales-planning.ts"),
);
const p = (id, extra = {}) => ({
  id,
  name: id,
  price: 100,
  status: "En modelado",
  startDate: "2026-09-01",
  dueDate: "2026-10-20",
  ...extra,
});
const projects = [
  p("a", { price: 100.25, promisedDate: "2026-10-08" }),
  p("b", { price: 200.1 }),
  p("c", { status: "Presupuesto" }),
  p("d", { status: "Entregado", promisedDate: "2026-11-01" }),
  p("e", { dueDate: "" }),
];
test("ventas solo se confirman con fecha explícita, independiente del estado antiguo", () => {
  const r = monthlySales(
    projects,
    [
      { project_id: "a", sale_date: "2026-10-01" },
      { project_id: "b", sale_date: "2026-10-02" },
      { project_id: "c", sale_date: "2026-10-03" },
    ],
    "2026-10",
    500,
  );
  assert.equal(r.sold, 400.35);
  assert.equal(r.remaining, 99.65);
  assert.equal(r.rows.length, 3);
  assert.equal(r.undated.length, 2);
});
test("una fecha por proyecto evita duplicar ventas", () => {
  assert.equal(
    monthlySales(
      projects,
      [
        { project_id: "a", sale_date: "2026-10-01" },
        { project_id: "a", sale_date: "2026-10-02" },
      ],
      "2026-10",
    ).sold,
    100.25,
  );
});
test("no inventa metas; distingue mes sin ventas", () => {
  assert.equal(monthlySales(projects, [], "2026-10").percent, null);
  assert.equal(monthlySales(projects, [], "2026-10").sold, 0);
});
test("entregas priorizan promesa y muestran vencidas y sin fecha", () => {
  const r = monthlyDeliveries(projects, "2026-10", "2026-10-09");
  assert.equal(r.pending, 3);
  assert.equal(r.overdue, 1);
  assert.equal(r.rows[0].id, "a");
  assert.equal(r.undated.length, 1);
  assert.equal(deliveryDate(projects[1]), "2026-10-20");
});
test("entregados no se cuentan pendientes", () => {
  const r = monthlyDeliveries(projects, "2026-11", "2026-10-09");
  assert.equal(r.pending, 0);
  assert.equal(r.delivered, 1);
});

const { proposedDelivery } = load(resolve("src/lib/sales-planning.ts"));
test("50 días calendario desde venta, cambio de mes y año", () => {
  assert.equal(proposedDelivery("2026-10-09"), "2026-11-28");
  assert.equal(proposedDelivery("2026-12-01"), "2027-01-20");
  assert.equal(proposedDelivery("2026-02-30"), "");
  assert.equal(proposedDelivery(""), "");
});

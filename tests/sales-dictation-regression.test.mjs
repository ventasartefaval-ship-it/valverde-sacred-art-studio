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
const { draftSale } = load(resolve("src/lib/valverde/sales-query.ts"));
test("Dictado completo, por partes y sin valores inventados", () => {
  const full = draftSale(
    "Registra una venta de un óleo del Sagrado Corazón por mil quinientos dólares al señor José Pérez con un anticipo de setecientos cincuenta",
    "2026-10-11",
  );
  assert.equal(full.amount, "1500");
  assert.equal(full.advance, "750");
  assert.equal(full.client, "José Pérez");
  assert.match(full.project, /Sagrado Corazón/);
  const fields = draftSale(
    "Concepto óleo del Sagrado Corazón, valor 1500, cliente José Pérez, anticipo 750",
    "2026-10-11",
  );
  assert.equal(fields.amount, "1500");
  assert.equal(fields.advance, "750");
  assert.equal(fields.client, "José Pérez");
  assert.equal(fields.project, "óleo del Sagrado Corazón");
  assert.equal(draftSale("valor mil quinientos", "2026-10-11").amount, "1500");
  assert.equal(draftSale("sin anticipo", "2026-10-11").advance, "0");
  assert.equal(draftSale("registra una venta", "2026-10-11").amount, "");
});

const sales = load(resolve("src/lib/valverde/sales-query.ts"));
test("ventas y metas no capturan pagos, gastos ni altas", () => {
  assert.equal(sales.saleCommand("Registra una venta con anticipo de 85"), true);
  for (const q of [
    "Registra un pago de 85 por la venta",
    "Registra un gasto de 85 para la venta",
    "Crea un cliente para una venta",
  ])
    assert.equal(sales.saleCommand(q), false);
  assert.equal(sales.targetCommand("Mi meta de ventas es $5000 para octubre de 2026"), true);
  assert.equal(sales.targetCommand("Establece la meta de noviembre de 2026 en $6000"), true);
  assert.equal(sales.targetCommand("Cuanto falta para la meta"), false);
  assert.equal(sales.targetAmount("Mi meta de ventas es $5000 para octubre de 2026"), "5000");
  assert.equal(sales.targetAmount("Establece la meta de noviembre de 2026 en $6000"), "6000");
  assert.equal(sales.targetAmount("Mi meta de ventas es tal para octubre de 2026"), "");
  assert.equal(
    sales.targetAmount("Mi meta de ventas es $5000 en octubre y $6000 en noviembre"),
    "",
  );
  for (const [month, date] of [
    ["octubre", "2026-10-01"],
    ["noviembre", "2026-11-01"],
  ])
    assert.equal(
      sales.resolveSalesPeriod(
        "Mi meta de ventas es $5000 para " + month + " de 2026",
        "2026-10-13",
      ).from,
      date,
    );
});

test("meta sin cifra y meses multiples no eligen datos", () => {
  assert.equal(sales.targetAmount("Mi meta de ventas es para octubre en 2026"), "");
  assert.throws(
    () =>
      sales.targetPeriod(
        "Mi meta de ventas es $5000 para octubre y noviembre de 2026",
        "2026-10-13",
      ),
    /Seleccione un mes/,
  );
});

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
const { commissionAnswer } = load(resolve("src/lib/valverde/commission-query.ts"));
const { commissionHistory } = load(resolve("src/lib/commission-history.ts"));
const d = {
  sellers: [
    { id: "s", name: "Chiara", commissionRate: 15 },
    { id: "p", name: "Giusepe Polanco", commissionRate: 10 },
  ],
  projects: [],
  expenses: [],
  laborEntries: [],
  molds: [],
  historicalCommissions: [
    { id: "h", sellerId: "s", total: 500, openingPaid: 50, workReference: "Obra histórica" },
  ],
  commissionPayments: [
    { id: "a", sellerId: "s", historicalCommissionId: "h", amount: 100, date: "2026-10-05" },
    { id: "b", sellerId: "s", historicalCommissionId: "h", amount: 50, date: "2026-10-08" },
    { id: "c", sellerId: "s", historicalCommissionId: "h", amount: 25, date: "2026-09-30" },
  ],
};
test("período usa abonos fechados; saldo incluye históricos una vez", () => {
  const r = commissionHistory(d, "2026-10-05", "2026-10-08");
  assert.equal(r.total, 150);
  assert.equal(r.undated, 50);
  assert.equal(r.accounts[0].pending, 275);
  assert.equal(r.rows.length, 2);
});
for (const q of [
  "¿Qué comisiones pagué esta semana?",
  "Muéstrame los abonos de comisiones entre el 5 y el 8 de octubre",
  "Dame los pagos de comisiones del cinco al ocho de octubre con nombres y saldos",
])
  test(q, () => {
    const a = commissionAnswer(q, d, "2026-10-08");
    assert.equal(a.kind, "records", a.text);
    assert.equal(a.sources[0].tables[0].rows.length, 2);
  });
for (const q of [
  "¿Cuánto le he abonado a Chiara?",
  "¿Qué comisiones tengo pendientes?",
  "¿Cuánto debo todavía a cada vendedor?",
  "Comisiones históricas pendientes de Kiara",
])
  test(q, () => assert.equal(commissionAnswer(q, d, "2026-10-08").kind, "records"));
test("Polanco septiembre sin datos no inventa", () => {
  const a = commissionAnswer("¿Cuánto pagué a Polanco durante septiembre?", d, "2026-10-08");
  assert.match(a.text, /No se encontraron/);
  assert.match(a.text, /2026-09/);
});
test("consulta de proveedores sigue su ruta", () =>
  assert.equal(commissionAnswer("Cuánto pagué a Tulio", d, "2026-10-08"), null));

test("consulta acumulada incluye abonos sin fecha una sola vez",()=>{const r=commissionHistory(d);assert.equal(r.total,225);assert.equal(r.rows.filter(x=>!x.date).length,1);});

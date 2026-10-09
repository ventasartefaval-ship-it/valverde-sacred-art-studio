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
const { loanSummary, loanBalance, loanMovements } = load(resolve("src/lib/loans.ts"));
const { loanAnswer } = load(resolve("src/lib/valverde/loan-query.ts"));
const loan = (id, direction, principal, interest = 0) => ({
  id,
  direction,
  person: id,
  date: "2026-10-05",
  principal,
  interest,
  concept: "Taller",
  due_date: null,
  voided: false,
  void_reason: "",
});
const d = {
  loans: [loan("Ana", "received", 1000, 100), loan("Luis", "granted", 500)],
  payments: [
    { id: "a", loan_id: "Ana", date: "2026-10-08", principal: 200, interest: 20, note: "" },
    { id: "b", loan_id: "Luis", date: "2026-10-08", principal: 100, interest: 0, note: "" },
  ],
};
test("capital, intereses y saldos separados", () => {
  assert.equal(loanBalance(d.loans[0], d.payments).pending, 880);
  assert.equal(loanSummary(d).payable, 880);
  assert.equal(loanSummary(d).receivable, 400);
});
test("cuatro direcciones y caja sin duplicaciones", () => {
  const m = loanMovements(d);
  assert.equal(m.length, 5);
  assert.equal(new Set(m.map((x) => x.id)).size, 5);
  assert.equal(
    m.filter((x) => x.kind === "Ingreso").reduce((s, x) => s + x.amount, 0),
    1100,
  );
  assert.equal(
    m.filter((x) => x.kind === "Egreso").reduce((s, x) => s + x.amount, 0),
    720,
  );
});
test("filtros inclusivos por fecha real de cada abono", () => {
  assert.equal(loanMovements(d, "2026-10-08", "2026-10-08").length, 3);
  assert.equal(loanMovements(d, "2026-10-09", "2026-10-09").length, 0);
});
test("anular conserva datos pero excluye caja y saldo", () => {
  const x = { ...d, loans: d.loans.map((l) => ({ ...l, voided: true })) };
  assert.equal(loanMovements(x).length, 0);
  assert.equal(loanSummary(x).active, 0);
  assert.equal(x.payments.length, 2);
});
test("saldado se cuenta como cancelado", () => {
  assert.equal(
    loanSummary({
      loans: [loan("A", "received", 100)],
      payments: [{ id: "x", loan_id: "A", date: "2026-10-08", principal: 100, interest: 0 }],
    }).settled,
    1,
  );
});
for (const q of [
  "¿Cuánto debo por préstamos?",
  "¿A quién le debo dinero?",
  "¿Quiénes me deben dinero?",
  "¿Cuánto he devuelto esta semana?",
  "Dame todos mis préstamos pendientes",
])
  test(q, () => {
    assert.equal(loanAnswer(q, d, "2026-10-09").kind, "records");
  });
test("devuelto no suma otorgados, capital original ni cobros", () =>
  assert.match(loanAnswer("¿Cuánto he devuelto esta semana?", d, "2026-10-09").text, /220/));
test("sin datos no inventa; filtros desconocidos aclaran", () => {
  assert.match(
    loanAnswer("Cuánto debo por préstamos", { loans: [], payments: [] }, "2026-10-09").text,
    /No se encontraron/,
  );
  assert.match(loanAnswer("Préstamos de Pedro", d, "2026-10-09").text, /aclarar/);
});

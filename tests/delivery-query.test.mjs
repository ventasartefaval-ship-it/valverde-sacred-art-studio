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
const { deliveryAnswer, isDeliveryQuestion } = load(resolve("src/lib/valverde/delivery-query.ts"));
const d = {
  clients: [],
  projects: [
    {
      id: "a",
      name: "Paneles",
      status: "Presupuesto",
      dueDate: "2026-09-18",
      promisedDate: "2026-10-20",
    },
    {
      id: "b",
      name: "Escultura",
      status: "En modelado",
      dueDate: "2026-10-31",
      promisedDate: "2026-09-27",
    },
    { id: "c", name: "Entregado", status: "Entregado", dueDate: "2026-10-15" },
    { id: "d", name: "Noviembre", status: "En modelado", dueDate: "2026-11-20" },
  ],
};
for (const q of [
  "CUALES SON LOS PROYECTOS QUE DEBO DE ENTREGAR EN OCTUBRE Y EN Q FECHAS",
  "Qué obras tengo que entregar en octubre",
  "Dame las entregas pendientes de octubre de 2026",
])
  test(q, () => {
    const a = deliveryAnswer(q, d, "2026-10-09");
    assert.equal(a.kind, "records", a.text);
    assert.equal(a.sources[0].tables[0].rows.length, 1);
    assert.equal(a.sources[0].tables[0].columns.length, 4);
  });
test("no inventa fechas y separa documentos", () => {
  assert.equal(isDeliveryQuestion("plazo de entrega de la cotización"), false);
  assert.equal(deliveryAnswer("Entregas de enero", d, "2026-10-09").kind, "missing");
});

test("la fecha antigua no arrastra entregas al mes equivocado", () => {
  const x = {
    clients: [],
    projects: [
      { name: "Virgen", status: "Presupuesto", promisedDate: "2026-11-10", dueDate: "2026-10-31" },
    ],
  };
  assert.equal(deliveryAnswer("Entregas de octubre", x, "2026-10-09").kind, "missing");
  assert.equal(
    deliveryAnswer("Entregas de noviembre", x, "2026-10-09").sources[0].tables[0].rows.length,
    1,
  );
});

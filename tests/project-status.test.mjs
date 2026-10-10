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
const { projectStatusOptions, PROJECT_STATUSES, STATUS_PROGRESS } = load(resolve("src/lib/types.ts"));
test("óleo usa estados generales sin términos de escultura", () => {
  assert.equal(JSON.stringify(projectStatusOptions("Óleo sobre lienzo o tabla", "Presupuesto")), JSON.stringify(["Presupuesto", "En proceso", "Listo para entrega", "Entregado"]));
});
test("escultura conserva sus estados y permite En proceso", () => {
  assert.equal(JSON.stringify(projectStatusOptions("Escultura")), JSON.stringify(PROJECT_STATUSES));
  assert.ok(STATUS_PROGRESS["En proceso"] > STATUS_PROGRESS.Presupuesto);
});
test("editar otra obra conserva un estado antiguo sin convertirlo", () => {
  assert.ok(projectStatusOptions("Mural", "En modelado").includes("En modelado"));
  assert.ok(!projectStatusOptions("Mural", "En modelado").includes("En policromía"));
});

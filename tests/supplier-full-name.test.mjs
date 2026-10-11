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
const {financialAnswer}=load(resolve('src/lib/valverde/financial.ts'));
test('nombre completo distingue Javier Soldador de Javier sin unir cuentas',()=>{
 const d={suppliers:[{id:'a',name:'JAVIER',company:'SOLDDAOR'},{id:'b',name:'JAVIER SOLDADOR',company:''}],projects:[],purchases:[{id:'old',supplierId:'a',total:380,paid:200,cancelledAt:'2026-10-10'},{id:'real',supplierId:'b',total:380,paid:200}],laborEntries:[],expenses:[]};
 const result=financialAnswer('Cuánto debo a Javier Soldador',d);
 assert.ok(result);assert.doesNotMatch(result.text,/varias personas/);assert.match(result.text,/180/);
 assert.doesNotMatch(financialAnswer('Cuánto debo a Javier',d).text,/180/);
 d.suppliers.push({id:'c',name:'JAVIER SOLDADOR',company:''});
 assert.match(financialAnswer('Cuánto debo a Javier Soldador',d).text,/varias personas/);
});

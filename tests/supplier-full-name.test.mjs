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
test('pagos de cualquier proveedor agrupados y filtrados por proyecto',()=>{
 const d={suppliers:[{id:'s',name:'Proveedor Uno',company:''}],projects:[{id:'p',name:'LETRERO INSTITUCIONAL ASILO SAN JOSE'},{id:'q',name:'OTRA OBRA'}],purchases:[{id:'a',supplierId:'s',projectId:'p',total:500,paid:200,concept:'trabajo'},{id:'b',supplierId:'s',projectId:'q',total:100,paid:100,concept:'trabajo'}],supplierPayments:[{id:'x',purchaseId:'a',amount:200,date:'2026-10-08',kind:'payment'},{id:'y',purchaseId:'b',amount:100,date:'2026-10-09',kind:'payment'}],laborEntries:[],expenses:[]};
 const a=financialAnswer('Quiero ver todos los pagos realizados a Proveedor Uno por proyecto',d);assert.equal(a.kind,'records');assert.equal(a.sources[0].tables[0].rows.length,3);
 const b=financialAnswer('Pagos realizados a Proveedor Uno por letrero institucional',d);assert.equal(b.kind,'records');assert.match(b.text,/200/);assert.doesNotMatch(b.text,/300/);
});

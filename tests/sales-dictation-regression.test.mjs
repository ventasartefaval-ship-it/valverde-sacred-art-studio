import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
function load(path){const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,require:id=>load(resolve(dirname(path),id+'.ts'))});return module.exports;}
const {draftSale}=load(resolve('src/lib/valverde/sales-query.ts'));
test('Dictado completo, por partes y sin valores inventados',()=>{
 const full=draftSale('Registra una venta de un óleo del Sagrado Corazón por mil quinientos dólares al señor José Pérez con un anticipo de setecientos cincuenta','2026-10-11');
 assert.equal(full.amount,'1500');assert.equal(full.advance,'750');assert.equal(full.client,'José Pérez');assert.match(full.project,/Sagrado Corazón/);
 const fields=draftSale('Concepto óleo del Sagrado Corazón, valor 1500, cliente José Pérez, anticipo 750','2026-10-11');assert.equal(fields.amount,'1500');assert.equal(fields.advance,'750');assert.equal(fields.client,'José Pérez');assert.equal(fields.project,'óleo del Sagrado Corazón');
 assert.equal(draftSale('valor mil quinientos','2026-10-11').amount,'1500');assert.equal(draftSale('sin anticipo','2026-10-11').advance,'0');assert.equal(draftSale('registra una venta','2026-10-11').amount,'');
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
const module={exports:{}};
vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/sales-origin.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports});
test('resumen agrupa valores de venta sin atribuir orígenes a históricos',()=>{
 const result=module.exports.salesOriginSummary([{price:10.1,salesOrigin:'Visita'},{price:20.2,salesOrigin:'Visita'},{price:50},{price:80,salesOrigin:'Referido'}]);
 assert.equal(result.find(r=>r.origin==='Visita').total,30.3);
 assert.equal(result.find(r=>r.origin==='Visita').count,2);
 assert.equal(result.find(r=>r.origin==='Sin especificar').total,50);
 assert.equal(result.find(r=>r.origin==='Publicidad').count,0);
});

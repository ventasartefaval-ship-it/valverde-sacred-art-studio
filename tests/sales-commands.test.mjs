import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
function load(path){const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,require:id=>load(resolve(dirname(path),id+'.ts'))});return module.exports;}
const s=load(resolve('src/lib/valverde/sales-query.ts'));
const today='2026-10-11',period=s.monthPeriod('2026-10');
const p=(id,extra={})=>({id,name:id,price:3000,advance:0,payments:[],...extra});
test('1. Voz/texto extrae venta y anticipo sin guardar y reconoce variantes',()=>{
 const d=s.draftSale('Valverde, registra una venta de un óleo del Sagrado Corazón por $1.500 al señor José Pérez, con un anticipo de $750',today);
 assert.equal(d.amount,'1500');assert.equal(d.advance,'750');assert.equal(d.client,'José Pérez');assert.equal(d.project,'óleo del Sagrado Corazón');
 for(const q of ['registra esta venta','cómo vamos con nuestras metas','Cuánto hemos vendido en octubre','Cuánto dinero hemos cobrado realmente','Cuánto nos falta para alcanzar los $10.000','Cuántas ventas hemos cerrado','Cuánto tenemos pendiente por cobrar','Cuánto necesitamos vender diariamente para cumplir la meta']) assert.ok(s.isSalesQuestion(q),q);
 assert.equal(s.isSalesQuestion('cuentas por cobrar por proyecto'),false);
 assert.equal(s.isSalesQuestion('comisiones de ventas'),false);
 assert.equal(s.draftSale('registra esta venta',today).amount,'');
});
test('2. Ventas, cobros y saldos distintos; fechas reales y sin duplicar anticipos',()=>{
 const r=s.commercialReport([p('a',{advance:1500,payments:[{amount:1500,date:'2026-10-05'}]}),p('b',{payments:[{amount:200,date:'2026-10-08'}]}),p('cotizacion')],[{project_id:'a',sale_date:'2026-10-05'},{project_id:'a',sale_date:'2026-10-05'}],period,today,10000);
 assert.equal(r.sold,3000);assert.equal(r.count,1);assert.equal(r.collected,1500);assert.equal(r.balance,1500);assert.equal(r.cash,1700);assert.equal(r.percent,30);assert.equal(r.remaining,7000);assert.equal(r.days,21);assert.equal(r.daily,333.34);
});
test('3. Histórico sin fecha no se asigna al período, futuro y sin venta quedan fuera',()=>{
 const r=s.commercialReport([p('old',{advance:750}),p('future',{payments:[{date:'2026-10-20',amount:100}]})],[{project_id:'future',sale_date:'2026-10-20'}],period,today);
 assert.equal(r.cash,0);assert.equal(r.sold,0);assert.equal(r.undatedCash,750);assert.equal(r.daily,null);
});
test('4. Metas mensuales y rangos personalizados usan fechas inclusive y año actual',()=>{
 assert.equal(s.resolveSalesPeriod('meta de ventas de $10.000 para octubre',today).to,'2026-10-31');
 assert.equal(s.resolveSalesPeriod('este mes',today).to,'2026-10-31');
 const custom=s.resolveSalesPeriod('entre el 5 y el 8 de octubre',today);assert.equal(custom.from,'2026-10-05');assert.equal(custom.to,'2026-10-08');
 assert.equal(s.targetFor(period,[{month:'2026-10',amount:10000}],[]),10000);
 assert.equal(s.targetFor(custom,[],[{...custom,amount:500}]),500);
 assert.throws(()=>s.resolveSalesPeriod('del 32 al 35 de octubre',today));
});
test('5. Valores monetarios, coincidencias de clientes y períodos finalizados',()=>{
 assert.equal(s.amountValue('1.500,50'),1500.5);assert.equal(s.amountValue('1,500.50'),1500.5);assert.ok(Number.isNaN(s.amountValue('mil pesos')));
 assert.equal(s.clientMatches([{name:'José Pérez'},{name:'Jose Perez'}],'José Pérez').length,2);
 const r=s.commercialReport([],[],{from:'2026-09-01',to:'2026-09-30'},today,10000);assert.equal(r.daily,null);assert.equal(r.remaining,10000);
 assert.match(s.commercialText(r,{from:'2026-09-01',to:'2026-09-30'},10000),/terminó/);
});
test('6. Guardado nuevo queda bloqueado hasta verificar migración; SQL define atomicidad e idempotencia',()=>{
 const repo=readFileSync('src/lib/sales-commands-repo.ts','utf8');assert.match(repo,/SALES_COMMAND_WRITES_ENABLED = false/);
 const sql=readFileSync('drizzle/migrations/0023_sales_commands.sql','utf8');assert.match(sql,/pg_advisory_xact_lock/);assert.match(sql,/PRIMARY KEY\(owner_user_id,request_id\)/);assert.match(sql,/v_receipt.payload<>p_data/);assert.match(sql,/is_commission_admin/);
 // Structural check only: no claim of a real database transaction test.
});

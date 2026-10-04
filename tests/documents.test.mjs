import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {resolve,dirname} from 'node:path';import {createRequire} from 'node:module';import ts from 'typescript';
const external=createRequire(import.meta.url);
function load(path){const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,TextDecoder,Uint8Array,require:id=>id.startsWith('.')?load(resolve(dirname(path),id+'.ts')):external(id)});return module.exports;}
const m=load(resolve('src/lib/documents/model.ts'));const a=load(resolve('src/lib/documents/analyze.ts'));
const data={clients:[{id:'c',name:'Richard Vázquez'}],projects:[{id:'p',name:'Visitación',code:'PRO-1'}],suppliers:[],laborEntries:[{person:'Tulio'}]};
test('extracción conservadora de cotización con vínculos sugeridos, sin creación automática',()=>{const r=a.analyzeDocumentText('COTIZACIÓN\nCliente: Richard Vázquez\nProyecto: Visitación\nFecha: 02/10/2026\nValor total: $1.950\nForma de pago: 50% anticipo\nPlazo de entrega: 30 días','cotizacion.pdf',data);assert.equal(r.draft.amount,1950);assert.equal(r.draft.document_date,'2026-10-02');assert.equal(r.draft.category,'Cotizaciones');assert.deepEqual([...r.clientIds],['c']);assert.deepEqual([...r.projectIds],['p']);assert.equal(r.draft.project_id,'p');assert.equal(r.draft.client_id,'c');});
test('datos ausentes, fechas inválidas e importes ambiguos no se inventan',()=>{const r=a.analyzeDocumentText('Total: 400\nValor: 500\nFecha: 31/02/2026','archivo.pdf',data);assert.equal(r.draft.amount,null);assert.equal(r.draft.document_date,'');assert.ok(r.warnings.some(w=>w.includes('varios importes')));assert.equal(a.analyzeDocumentText('','archivo.pdf',data).draft.amount,null);});
test('privacidad y consentimiento son independientes incluso en categorías sensibles',()=>{for(const title of ['cedula Tulio','RUC','cuenta bancaria','contrato laboral']){const r=a.analyzeDocumentText(title,title+'.pdf',data);for(const privacy of ['Normal','Privado'])for(const use_in_ai of [false,true]){const d=m.enforcePrivacy({...r.draft,privacy,use_in_ai});assert.equal(d.privacy,privacy);assert.equal(d.use_in_ai,use_in_ai);assert.equal(m.indexableAttributes(d)!==null,use_in_ai);}}assert.equal(m.blankDocument().use_in_ai,false);});
test('archivo completo y metadatos sirven para buscar, sin HTML ni inferencias',()=>{const d={...m.blankDocument(),title:'Archivo',document_type:'Contrato',category:'Contratación pública / Estado',original_name:'contrato-san-sebastian.pdf',metadata:{...m.blankMetadata(),client_name:'Richard Vázquez'}};assert.ok(m.matchesDocumentSearch(d,'Contratos con el Estado'));assert.ok(m.matchesDocumentSearch(d,'Richard Vazquez'));assert.ok(!m.matchesDocumentSearch(d,'Tulio'));});
test('validación de archivos y firmas rechaza contenido disfrazado',async()=>{assert.throws(()=>m.documentMime({name:'script.html',type:'text/html',size:10}));assert.throws(()=>m.documentMime({name:'big.pdf',type:'application/pdf',size:30*1024*1024}));await assert.rejects(m.verifyDocumentFile(new File(['<script>bad</script>'],'fake.pdf',{type:'application/pdf'})));await m.verifyDocumentFile(new File(['%PDF-1.7\n'],'test.pdf',{type:'application/pdf'}));await assert.rejects(m.verifyDocumentFile(new File(['<!DOCTYPE xml>'],'invoice.xml',{type:'application/xml'})));});
test('normal requiere consentimiento explícito antes de preparar atributos de índice',()=>{const d={...m.blankDocument(),id:'d',privacy:'Normal',use_in_ai:false};assert.equal(m.indexableAttributes(d),null);assert.equal(m.indexableAttributes({...d,use_in_ai:true}).document_id,'d');});

test('persistencia prepara solo metadatos revisados, respeta permisos independientes y limpia un archivo si falla la ficha',async()=>{
 const events=[];const fake={auth:{getUser:async()=>({data:{user:{id:'owner'}},error:null})},storage:{from:()=>({upload:async(path,file)=>{events.push(['upload',path,file.size]);return {error:null};},remove:async(paths)=>{events.push(['remove',paths]);return {error:null};}})},from:()=>({insert:async(row)=>{events.push(['insert',row]);return {error:{message:'test failure'}};}})};
 function repoLoad(path){const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,crypto:globalThis.crypto,TextDecoder,Uint8Array,require:id=>id==='@/integrations/supabase/client'?{supabase:fake}:id.startsWith('.')?load(resolve(dirname(path),id+'.ts')):external(id)});return module.exports;}
 const repo=repoLoad(resolve('src/lib/documents/repo.ts'));const draft={...m.blankDocument(),title:'Cédula de prueba',document_type:'Cédula',category:'Personal / Trabajadores',privacy:'Normal',use_in_ai:true};
 await assert.rejects(repo.saveDocument(draft,new File(['%PDF-1.4\n'],'prueba.pdf',{type:'application/pdf'})));
 assert.equal(events[0][0],'upload');assert.equal(events[1][1].privacy,'Normal');assert.equal(events[1][1].use_in_ai,true);assert.equal(events[2][0],'remove');assert.ok(!JSON.stringify(events[1][1]).includes('base64'));
});

test('guardar sin valor, vínculos, expediente ni texto OCR; defaults normales',()=>{const d=m.documentDraftSchema.parse({...m.blankDocument(),title:'Original escaneado'});assert.equal(d.amount,null);assert.equal(d.dossier_id,'');assert.equal(d.document_type,'Sin clasificar');assert.equal(d.privacy,'Normal');assert.equal(d.use_in_ai,false);});
test('coincidencias ambiguas no vinculan un cliente arbitrario',()=>{const r=a.analyzeDocumentText('Richard Vázquez y María Pérez','archivo.pdf',{...data,clients:[...data.clients,{id:'c2',name:'María Pérez'}]});assert.equal(r.draft.client_id,'');assert.equal(r.clientIds.length,2);});

test('eliminación lógica revoca IA, conserva vínculos y usa control de concurrencia',async()=>{
 const calls=[];let fail=false;
 const query={update:patch=>{calls.push(['update',patch]);return query;},is:(...args)=>{calls.push(['is',...args]);return query;},eq:(...args)=>{calls.push(['eq',...args]);return query;},select:()=>query,single:async()=>fail?{error:new Error('conflict'),data:null}:{error:null,data:{id:'d'}}};
 const module={exports:{}};
 vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/documents/repo.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,require:id=>id==='@/integrations/supabase/client'?{supabase:{from:()=>query}}:load(resolve('src/lib/documents/model.ts'))});
 const d={id:'d',updated_at:'version'};
 await module.exports.archiveDocument(d);
 assert.equal(calls[0][1].use_in_ai,false);assert.ok(Date.parse(calls[0][1].deleted_at));
 assert.deepEqual(Object.keys(calls[0][1]).sort(),['deleted_at','use_in_ai']);
 assert.ok(calls.some(c=>c[0]==='is'&&c[1]==='deleted_at'&&c[2]===null));
 assert.ok(calls.some(c=>c[0]==='eq'&&c[1]==='updated_at'&&c[2]==='version'));
 fail=true;await assert.rejects(module.exports.archiveDocument(d));
});

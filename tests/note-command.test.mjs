import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const load=(file,req=()=>({}))=>{const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports,require:req});return module.exports;};
const {parseNoteCommand}=load('src/lib/valverde/note-command.ts');
const vc=load('src/lib/valverde/voice-commands.ts');
test('reconoce las cuatro órdenes',()=>{
  assert.equal(parseNoteCommand('Registra en notas y pendientes: comprar pan de oro').noteKind,'Nota');
  assert.equal(parseNoteCommand('registra una nota: llamar al padre Luis').noteKind,'Nota');
  assert.equal(parseNoteCommand('Guarda una nota: idea').kind,'note');
  assert.equal(parseNoteCommand('Registra un pendiente: revisar molde').noteKind,'Pendiente');
  assert.equal(parseNoteCommand('¿cuánto gasté en notas?'),null);
});
test('prioridad: pagar 40 a Marco es solo una nota y no inventa fecha',()=>{
  const t='Registra en notas y pendientes: pagar 40 dólares a Marco hoy';
  const r=parseNoteCommand(t);
  assert.equal(r.kind,'note');assert.equal(r.noteKind,'Nota');
  assert.equal(r.content,'pagar 40 dólares a Marco hoy');
  assert.equal('due_date' in r,false);
});
test('contenido vacío pide el dato',()=>{
  assert.equal(parseNoteCommand('Registra una nota:').kind,'missing');
  assert.equal(parseNoteCommand('registra un pendiente   ').kind,'missing');
});
test('listas, teléfonos y saltos de línea se conservan literalmente',()=>{
  const r=parseNoteCommand('Registra una nota:\n- Tulio 0991234567\n- 3 kg de resina\n\n2) barniz');
  assert.equal(r.content,'- Tulio 0991234567\n- 3 kg de resina\n\n2) barniz');
  assert.equal(r.title,'Tulio 0991234567');
});
function db({insertFails=false,existing=null}={}){const rows=new Map(existing?[[existing.id,existing]]:[]);let inserts=0;
  const table=()=>{let op,val,id;const q={insert(v){op='i';val=v;return q;},select(){return q;},eq(_c,v){id=v;return q;},
    async single(){inserts++;if(insertFails||rows.has(val.id))return {data:null,error:{}};rows.set(val.id,val);return {data:val,error:null};},
    async maybeSingle(){return {data:rows.get(id)??null,error:null};}};return q;};
  return {rows,get inserts(){return inserts;},supabase:{from:table}};}
test('guardado confirmado y sin duplicado al reintentar con el mismo id',async()=>{
  const d=db();const n=load('src/lib/notes.ts',()=>({supabase:d.supabase}));
  const a=await n.createNoteOnce('x1',{title:'T',content:'C',kind:'Nota'});
  const b=await n.createNoteOnce('x1',{title:'T',content:'C',kind:'Nota'});
  assert.equal(a.id,'x1');assert.equal(b.id,'x1');assert.equal(d.rows.size,1);
});
test('fallo no confirmado se rechaza',async()=>{
  const d=db({insertFails:true});const n=load('src/lib/notes.ts',()=>({supabase:d.supabase}));
  await assert.rejects(n.createNoteOnce('x2',{title:'T',content:'C',kind:'Nota'}),/No se pudo confirmar/);
});

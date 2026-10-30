import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

function harness(available=true) {
  const writes=[],filters=[];let columns='';
  const row={id:'fixture',title:'Tarea',content:'Texto',kind:'Pendiente',completed:true,archived:false,due_date:null,updated_at:'version',deleted_at:null,status:null,priority:null};
  const query={select(value){columns=value;return query;},eq(...args){filters.push(args);return query;},update(value){writes.push(value);return query;},insert(value){writes.push(value);return query;},async single(){return {data:{id:'fixture'},error:null};},async order(){return !available&&columns.includes('status')?{data:null,error:{code:'42703'}}:{data:[row],error:null};}};
  const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/notes.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports,require:()=>({supabase:{from:()=>query}})});
  return {...module.exports,writes,filters};
}
test('lectura legacy infiere completado sin escribir ni cambiar la nota',async()=>{
  const h=harness();const notes=await h.loadNotes();assert.equal(notes[0].status,'Completado');assert.equal(notes[0].priority,'Media');assert.equal(h.writes.length,0);assert.equal(h.isTaskTrackingAvailable(),true);
});
test('guardar seguimiento transmite estado y vínculos, conserva la versión optimista',async()=>{
  const h=harness();const [old]=await h.loadNotes();await h.saveNote({...old,status:'En proceso',priority:'Alta',project_id:'own-project',client_id:'own-client',completed:false},old);
  assert.equal(h.writes[0].status,'En proceso');assert.equal(h.writes[0].completed,false);assert.equal(h.writes[0].priority,'Alta');assert.equal(h.writes[0].project_id,'own-project');assert.equal(h.writes[0].client_id,'own-client');assert.ok(h.filters.some(([key,value])=>key==='updated_at'&&value==='version'));
});
test('un esquema pendiente permite lo anterior pero no descarta campos nuevos',async()=>{
  const h=harness(false);const [old]=await h.loadNotes();assert.equal(h.isTaskTrackingAvailable(),false);
  await h.saveNote({...old,title:'Texto anterior editado'},old);assert.equal(h.writes.length,1);assert.ok(!('status' in h.writes[0]));
  await assert.rejects(h.saveNote({...old,status:'En proceso'},old),/Falta activar/);assert.equal(h.writes.length,1);
});

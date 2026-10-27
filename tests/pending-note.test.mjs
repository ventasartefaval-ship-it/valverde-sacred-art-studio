import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

function load() {
  const module = {exports:{}};
  vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/valverde/pending-note.ts','utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS},
  }).outputText, {module,exports:module.exports,require:()=>({})});
  return module.exports;
}
function storage() {
  const values = new Map();
  return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
}
const draft={title:'Lista de prueba',content:'- resina\n- llamar al taller',kind:'Nota'};

test('navegar y reenviar el mismo contenido conserva el identificador de la cuenta',()=>{
  const s=storage();
  const first=load().rememberPendingNote(s,'owner-a','Registra una nota: lista',draft,()=> 'request-a');
  const afterNavigation=load().rememberPendingNote(s,'owner-a','Por favor, guarda una nota: lista',draft,()=>assert.fail('no debe crear otro id'));
  assert.equal(first.id,afterNavigation.id);
  assert.equal(load().pendingNoteText(s,'owner-a'),'Registra una nota: lista');
});
test('cambiar de cuenta no recupera textos ni solicitudes de otra persona',()=>{
  const s=storage(), n=load();
  n.rememberPendingNote(s,'owner-a','Texto privado de prueba',draft,()=> 'request-a');
  assert.equal(n.pendingNoteText(s,'owner-b'),'');
  assert.equal(n.rememberPendingNote(s,'owner-b','Otra cuenta',draft,()=> 'request-b').id,'request-b');
});
test('una confirmación limpia solo su solicitud y conserva otros intentos inciertos',()=>{
  const s=storage(),n=load();
  n.rememberPendingNote(s,'owner-a','Uno',draft,()=> 'one');
  n.rememberPendingNote(s,'owner-a','Dos',{...draft,content:'Otra nota'},()=> 'two');
  n.forgetPendingNote(s,'owner-a','two');
  assert.equal(n.pendingNoteText(s,'owner-a'),'Uno');
  n.forgetPendingNote(s,'owner-a','one');
  assert.equal(n.pendingNoteText(s,'owner-a'),'');
});
test('almacenamiento bloqueado o corrupto no genera un intento nuevo silenciosamente',()=>{
  const n=load();
  assert.throws(()=>n.rememberPendingNote({...storage(),setItem(){throw new Error('blocked');}},'owner-a','Texto',draft,()=> 'one'));
  assert.throws(()=>n.rememberPendingNote({...storage(),getItem(){return '{invalid';}},'owner-a','Texto',draft,()=>assert.fail('no id')));
  assert.throws(()=>n.rememberPendingNote(storage(),'','Texto',draft,()=>assert.fail('no id')));
});

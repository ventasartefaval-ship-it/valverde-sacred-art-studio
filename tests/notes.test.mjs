import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function harness(fail=false){const calls=[];const query={};for(const name of ['insert','update','eq','select'])query[name]=(...args)=>{calls.push([name,...args]);return query;};query.single=async()=>fail?{error:{},data:null}:{data:{id:'note'},error:null};const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/notes.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports,require:()=>({supabase:{from:()=>query}})});return {...module.exports,calls};}
test('apuntes limpian fecha y completado; vacíos no se guardan',async()=>{const h=harness();await assert.rejects(h.saveNote(h.blankNote()),/título/);assert.equal(h.calls.length,0);await h.saveNote({...h.blankNote(),title:' Idea ',completed:true,due_date:'2026-10-01'});assert.equal(h.calls[0][1].title,'Idea');assert.equal(h.calls[0][1].completed,false);assert.equal(h.calls[0][1].due_date,null);});
test('pendientes conservan fecha y comprueban versión al completar o archivar',async()=>{const h=harness();await h.saveNote({...h.blankNote(),title:'Tarea',kind:'Pendiente',completed:true,archived:true,due_date:'2026-10-01'},{id:'one',updated_at:'version'});assert.equal(h.calls[0][1].completed,true);assert.equal(h.calls[0][1].archived,true);assert.equal(h.calls[0][1].due_date,'2026-10-01');assert.ok(h.calls.some(c=>c[0]==='eq'&&c[1]==='updated_at'&&c[2]==='version'));});
test('errores no se presentan como guardados',async()=>{const h=harness(true);await assert.rejects(h.saveNote({...h.blankNote(),title:'Tarea'}),/No se pudo guardar/);});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('un esquema anterior conserva la lectura de notas sin afirmar que existe papelera', async () => {
  const calls = [];
  const supabase = { from() {
    let columns;
    const query = {
      select(value) { columns = value; calls.push(value); return query; },
      async order() {
        return columns.includes('deleted_at')
          ? { error: { code: '42703' }, data: null }
          : { error: null, data: [{ id: 'fixture', title: 'Nota anterior', content: 'Conservar' }] };
      },
    };
    return query;
  } };
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/notes.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { module, exports: module.exports, require: () => ({ supabase }) });
  const notes = await module.exports.loadNotes();
  assert.equal(notes[0].content, 'Conservar');
  assert.equal(notes[0].deleted_at, null);
  assert.equal(calls.length, 3);
  assert.equal(module.exports.isTaskTrackingAvailable(), false);
});

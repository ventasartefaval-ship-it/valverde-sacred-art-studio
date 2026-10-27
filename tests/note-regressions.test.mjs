import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(file, dependency = () => ({})) {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { module, exports: module.exports, require: dependency });
  return module.exports;
}

const { parseNoteCommand } = load('src/lib/valverde/note-command.ts');

test('preserva la primera viñeta sin dos puntos en una lista dictada', () => {
  const body = '- resina\n- estireno\n- llamar al proveedor';
  const result = parseNoteCommand(`Registra una nota\n${body}`);
  assert.equal(result?.kind, 'note');
  assert.equal(result.content, body);
});

test('acepta una petición cortés sin perder teléfonos ni importes', () => {
  const body = 'Contacto de prueba Á: 000 000 0000; consultar $490,00';
  const result = parseNoteCommand(`Por favor, registra en notas y pendientes: ${body}`);
  assert.equal(result?.kind, 'note');
  assert.equal(result.noteKind, 'Nota');
  assert.equal(result.content, body);
});

test('un identificador existente con otro contenido no confirma la nota solicitada', async () => {
  const other = { id: 'same-id', title: 'Otro título', content: 'Otro contenido', kind: 'Nota' };
  const supabase = { from() {
    const q = {
      insert() { return q; }, select() { return q; }, eq() { return q; },
      async single() { return { error: { code: '23505' }, data: null }; },
      async maybeSingle() { return { error: null, data: other }; },
    };
    return q;
  }};
  const { createNoteOnce } = load('src/lib/notes.ts', () => ({ supabase }));
  await assert.rejects(createNoteOnce('same-id', { title: 'Mi título', content: 'Mi contenido', kind: 'Nota' }));
});

import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import ts from "typescript";
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync("src/components/valverde/VoiceInput.tsx", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText,
  { module, exports: module.exports, require: () => ({}), setTimeout, clearTimeout },
);
const { createDictationController } = module.exports;
class Recognition {
  static all = [];
  constructor() {
    Recognition.all.push(this);
  }
  start() {}
  stop() {}
  abort() {}
}
function setup() {
  const text = [],
    phases = [],
    errors = [],
    timers = new Map();
  let next = 0;
  const controller = createDictationController(
    Recognition,
    {
      text: (value) => text.push(value),
      phase: (value) => phases.push(value),
      preview: () => {},
      error: (value) => {
        if (value) errors.push(value);
      },
    },
    {
      set: (fn) => {
        timers.set(++next, fn);
        return next;
      },
      clear: (id) => timers.delete(id),
    },
  );
  return { controller, text, phases, errors, timers };
}
test("El dictado confirma texto una sola vez y no crea dos sesiones por doble toque", () => {
  const h = setup(),
    count = Recognition.all.length;
  try {
    h.controller.start();
    h.controller.start();
    assert.equal(Recognition.all.length, count + 1);
    const r = Recognition.all.at(-1);
    r.onstart();
    r.onresult({ results: [[{ transcript: "Quiere el medallón" }]] });
    r.onresult({ results: [[{ transcript: "Quiere el medallón beige" }]] });
    assert.equal(h.text.length, 0);
    h.controller.stop();
    r.onend();
    assert.equal(h.text.length, 1);
    assert.equal(h.text[0], "Quiere el medallón beige");
    assert.equal(h.phases.at(-1), "idle");
  } finally {
    h.controller.dispose();
  }
});
test("Un error de red conserva lo recibido y libera el micrófono", () => {
  const h = setup(),
    other = setup();
  try {
    h.controller.start();
    const r = Recognition.all.at(-1);
    r.onresult({ results: [[{ transcript: "Volver a escribir el miércoles" }]] });
    r.onerror({ error: "network" });
    assert.equal(h.text[0], "Volver a escribir el miércoles");
    assert.match(h.errors[0], /Conservé/);
    other.controller.start();
    assert.equal(other.phases.at(-1), "starting");
  } finally {
    h.controller.dispose();
    other.controller.dispose();
  }
});
test("Dos campos no toman el micrófono a la vez y salir no confirma un borrador", () => {
  const a = setup(),
    b = setup();
  try {
    a.controller.start();
    b.controller.start();
    assert.match(b.errors[0], /otro micrófono/);
    Recognition.all.at(-1).onresult({ results: [[{ transcript: "Borrador que se cancela" }]] });
    a.controller.dispose();
    assert.equal(a.text.length, 0);
    b.controller.start();
    assert.equal(b.phases.at(-1), "starting");
  } finally {
    a.controller.dispose();
    b.controller.dispose();
  }
});
test("El tiempo de arranque libera la sesión y permite un intento nuevo", () => {
  const h = setup();
  try {
    h.controller.start();
    [...h.timers.values()][0]();
    assert.equal(h.phases.at(-1), "idle");
    assert.match(h.errors[0], /no llegó a activarse/);
    h.controller.start();
    assert.equal(h.phases.at(-1), "starting");
  } finally {
    h.controller.dispose();
  }
});

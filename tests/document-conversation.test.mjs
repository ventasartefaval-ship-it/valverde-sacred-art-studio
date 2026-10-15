import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";
const external = createRequire(import.meta.url);
function load(path) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      Intl,
      require: (id) =>
        id.startsWith(".") ? load(resolve(dirname(path), id + ".ts")) : external(id),
    },
  );
  return module.exports;
}
const m = load(resolve("src/lib/documents/model.ts"));
const c = load(resolve("src/lib/valverde/document-conversation.ts"));
const data = {
  clients: [{ id: "client", name: "Industria Arrocera Sarmiento" }],
  projects: [],
  suppliers: [],
};
const doc = (id, date) => ({
  ...m.blankDocument(),
  use_in_ai: true,
  id,
  title: "Virgen",
  client_id: "client",
  document_date: date,
  created_at: date,
  document_type: "Cotización",
  path: "owner/test.pdf",
  metadata: { ...m.blankMetadata(), payment_terms: "Anticipo registrado" },
});
const docs = [doc("new", "2026-10-02"), doc("old", "2026-09-26")];
test("nombre aproximado y referencia arroz resuelven clientes reales", () => {
  for (const q of ["Búscame lo de Sarmientp", "La cotización de la señora del arroz"])
    assert.equal(c.documentConversation(q, docs, data).documents.length, 2);
});
test("última, pago y anterior mantienen conjunto y selección", () => {
  let r = c.documentConversation("Búscame Sarmiento", docs, data);
  r = c.documentConversation("La última", docs, data, r.context);
  assert.equal(r.context.selectedId, "new");
  r = c.documentConversation("¿Cuál era la forma de pago?", docs, data, r.context);
  assert.match(r.text, /Anticipo registrado/);
  r = c.documentConversation("No, esa no, la anterior", docs, data, r.context);
  assert.equal(r.context.selectedId, "old");
});
test("fecha filtra y solo consulta documentos con consentimiento, incluso privados", () => {
  assert.equal(
    c.documentConversation("Cotización de Sarmiento de octubre", docs, data).documents[0].id,
    "new",
  );
  assert.equal(
    c.documentConversation(
      "Sarmiento",
      docs.map((d) => ({ ...d, privacy: "Privado" })),
      data,
    ).documents.length,
    2,
  );
  assert.equal(
    c.documentConversation(
      "Sarmiento",
      docs.map((d) => ({ ...d, use_in_ai: false })),
      data,
    ).documents.length,
    0,
  );
});
test("no atribuye total a variante y conserva lectura auxiliar exacta", () => {
  const one = [{ ...docs[0], amount: 2000 }];
  let r = c.documentConversation("Sarmiento", one, data);
  r = c.documentConversation("¿Cuánto era la de color?", one, data, r.context);
  assert.ok(!r.text.includes("2.000"));
  assert.match(r.text, /No hay un precio confirmado/);
  r = c.documentConversation("¿Cuánto era la de color?", one, data, r.context, [], {
    new: "Policromada: 1500 según documento de prueba",
  });
  assert.match(r.text, /Lectura auxiliar/);
  assert.match(r.text, /Policromada: 1500/);
});
test("nombres desconocidos no devuelven un documento arbitrario", () => {
  assert.equal(c.documentConversation("Busca lo de Desconocido", docs, data).documents.length, 0);
});
test("contexto no reutiliza documentos eliminados o con permiso revocado", () => {
  const r = c.documentConversation("Sarmiento", docs, data);
  assert.equal(c.documentConversation("La última", [], data, r.context).documents.length, 0);
});

test("revocar IA excluye también el contexto y texto auxiliar anterior", () => {
  const r = c.documentConversation("Sarmiento", docs, data);
  const denied = docs.map((d) => ({ ...d, use_in_ai: false }));
  assert.equal(
    c.documentConversation("La última", denied, data, r.context, [], {
      new: "información anterior",
    }).documents.length,
    0,
  );
});
test("consultas explícitas de pagos salen del contexto documental", () => {
  for (const q of [
    "Cuánto he pagado esta semana",
    "Pagos del 5 al 8 de octubre de 2026",
    "Cuánto pagué a Tulio",
  ])
    assert.equal(c.isDocumentQuestion(q, { ids: ["new"] }), false);
  assert.equal(c.isDocumentQuestion("Cuál era la forma de pago", { ids: ["new"] }), true);
});

test("consultas de dinero recibido y costos no quedan atrapadas en la cotización anterior", () => {
  for (const q of [
    "Cuánto dinero recibido del proyecto Corazón de Jesús réplica",
    "Cuánto me ha pagado el cliente del proyecto Corazón de Jesús réplica",
    "Cuál es el costo del proyecto San Sebastián",
  ])
    assert.equal(c.isDocumentQuestion(q, { ids: ["new"] }), false);
  assert.equal(c.isDocumentQuestion("Cuál era el valor de la cotización", { ids: ["new"] }), true);
});

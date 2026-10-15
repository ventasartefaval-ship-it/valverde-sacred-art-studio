import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import ts from "typescript";
const cache = new Map();
function load(path) {
  if (cache.has(path)) return cache.get(path);
  const module = { exports: {} };
  cache.set(path, module.exports);
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      Intl,
      require: (id) => load(resolve(dirname(path), id + ".ts")),
    },
  );
  return module.exports;
}
const { customerPaymentAnswer: answer } = load(
  resolve("src/lib/valverde/customer-payments-query.ts"),
);
const { isSalesQuestion, resolveSalesPeriod } = load(resolve("src/lib/valverde/sales-query.ts"));
const { financialAnswer } = load(resolve("src/lib/valverde/financial.ts"));
const project = {
  id: "p",
  name: "CORAZÓN DE JESÚS REPLICA",
  code: "PRO-2026-0002",
  price: 400,
  advance: 140,
  payments: [
    { id: "x", date: "2026-09-25", amount: 140, method: "Transferencia", note: "Primera cuota" },
  ],
};
const data = {
  projects: [
    project,
    {
      ...project,
      id: "p2",
      name: "Corazón de Jesús de cuerpo entero",
      code: "PRO-2026-0008",
      price: 2500,
      advance: 0,
      payments: [],
    },
  ],
  clients: [],
  suppliers: [{ id: "s", name: "Tulio", company: "Taller Tulio" }],
  purchases: [],
  expenses: [],
  laborEntries: [],
};
test("actual reported phrases return customer payments, price and current balance", () => {
  for (const q of [
    "Muéstrame los abonos realizados del corazón de Jesús réplica",
    "Dinero recibido del proyecto Corazón de Jesús réplica",
    "¿Qué abonos me ha pagado el cliente por el proyecto CORAZÓN DE JESÚS RÉPLICA, código PRO-2026-0002?",
    "Por cobrar del proyecto Corazón de Jesús réplica",
  ]) {
    const r = answer(q, data, "2026-10-15");
    assert.equal(r.kind, "records", q);
    assert.match(r.text, /140/);
    assert.match(r.text, /260/);
    assert.match(r.text, /2026-09-25/);
    assert.match(r.text, /Transferencia/);
    assert.equal(r.sources[0].module, "Proyectos · Cobros de clientes");
  }
});
test("read queries never become registrations; supplier payments stay separate", () => {
  assert.equal(
    answer("Registra un cobro de 100 del cliente para Corazón de Jesús réplica", data),
    null,
  );
  assert.equal(answer("Abonos a Tulio del proyecto Corazón de Jesús réplica", data), null);
  assert.equal(
    answer("Por pagar al proveedor Tulio del proyecto Corazón de Jesús réplica", data),
    null,
  );
  assert.match(answer("Abonos", data).text, /Pagaste a un proveedor o recibiste dinero/);
  assert.equal(answer("Dinero recibido del proyecto Desconocido", data).kind, "missing");
  assert.equal(answer("Abonos del proyecto Corazón de Jesús", data).kind, "missing");
});
test("received period is independent of current accumulated balance and undated advances", () => {
  const r = answer(
    "Dinero recibido del proyecto Corazón de Jesús réplica este mes",
    data,
    "2026-10-15",
  );
  assert.match(r.text, /2026-10-01/);
  assert.match(r.text, /No hay cobros con fecha registrada/);
  assert.match(r.text, /Total recibido acumulado:.*140/);
  assert.match(r.text, /260/);
  const d = { ...data, projects: [{ ...project, payments: [] }] };
  const historical = answer("Dinero recibido del proyecto Corazón de Jesús réplica", d);
  assert.match(historical.text, /140/);
  assert.match(historical.text, /no tiene una fecha/);
  assert.equal(historical.sources[0].tables[0].rows.length, 0);
  assert.equal(
    answer("Dinero recibido del proyecto Corazón de Jesús réplica", {
      ...data,
      projects: [{ ...project, payments: [{ ...project.payments[0], amount: NaN }] }],
    }).kind,
    "missing",
  );
});
test("simple monthly sales and targets stay in sales while project collections do not", () => {
  assert.equal(isSalesQuestion("Ventas de este mes"), true);
  assert.equal(isSalesQuestion("Metas de este mes"), true);
  assert.equal(isSalesQuestion("Cuánto he cobrado del proyecto Corazón de Jesús réplica"), false);
  assert.equal(resolveSalesPeriod("Metas del mes", "2026-10-15").from, "2026-10-01");
});
test("cost and supplier shorthand preserve their meaning", () => {
  const d = {
    ...data,
    purchases: [
      { id: "buy", projectId: "p", supplierId: "s", concept: "Pintura", total: 100, paid: 40 },
    ],
    expenses: [
      {
        id: "cost",
        projectId: "p",
        amount: 25,
        category: "Pintura",
        concept: "Materiales",
        supplier: "Tulio",
        date: "2026-09-25",
      },
    ],
  };
  assert.match(financialAnswer("Costo del proyecto Corazón de Jesús réplica", d).text, /25/);
  assert.match(
    financialAnswer("Por pagar a Tulio del proyecto Corazón de Jesús réplica", d).text,
    /60/,
  );
  assert.match(
    financialAnswer("Abonos a Tulio del proyecto Corazón de Jesús réplica", d).text,
    /40/,
  );
});

test("short supplier and customer write requests prepare distinct review drafts", () => {
  const { parseVoiceCommand } = load(resolve("src/lib/valverde/voice-commands.ts"));
  const context = {
    today: "2026-10-15",
    supplierNames: ["Tulio"],
    suppliers: [{ id: "s", name: "Tulio", company: "Taller Tulio" }],
    projects: [project],
    purchases: [{ id: "buy", projectId: "p", supplierId: "s", paid: 40 }],
  };
  const paid = parseVoiceCommand(
    "Abonar $50 a Tulio del proyecto CORAZÓN DE JESÚS REPLICA hoy por transferencia",
    context,
  );
  assert.equal(paid.kind, "supplier_payment");
  assert.equal(paid.amount, "50");
  assert.equal(paid.project, "p");
  assert.equal(paid.purchase, "buy");
  assert.equal(paid.expectedPaid, 40);
  const received = parseVoiceCommand(
    "Recibí $100 del cliente para el proyecto CORAZÓN DE JESÚS REPLICA hoy en efectivo",
    context,
  );
  assert.equal(received.kind, "income");
  assert.equal(received.amount, "100");
  assert.equal(received.project, "p");
  assert.equal(received.purchase, "");
  assert.equal(
    parseVoiceCommand(
      "Muéstrame el registro de abonos del proyecto CORAZÓN DE JESÚS REPLICA",
      context,
    ),
    null,
  );
  const multiple = parseVoiceCommand("Abonar $50 a Tulio del proyecto CORAZÓN DE JESÚS REPLICA", {
    ...context,
    purchases: [...context.purchases, { ...context.purchases[0], id: "buy2" }],
  });
  assert.equal(multiple.purchase, "");
});

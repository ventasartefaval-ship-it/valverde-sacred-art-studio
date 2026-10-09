import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
function load(path) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { module, exports: module.exports, require: (id) => load(resolve(dirname(path), id + ".ts")) },
  );
  return module.exports;
}
const { costStages, changeCostProject } = load(resolve("src/lib/cost-config.ts"));
const { financialAnswer, expandFinancialFollowup } = load(resolve("src/lib/valverde/financial.ts"));
const data = {
  suppliers: [{ id: "s", name: "Tulio", company: "Taller Tulio" }],
  projects: [{ id: "p", name: "Obra Azul", code: "PRO-1" }],
  purchases: [
    { id: "c", supplierId: "s", projectId: "p", concept: "Mano de obra", total: 1000, paid: 200 },
  ],
  laborEntries: [{ person: "Tulio", projectId: "p", amount: 800 }],
  expenses: [],
};
test("etapas por obra, vacío sin proyecto y esculturas conservadas", () => {
  assert.equal(costStages().length, 0);
  assert.ok(costStages("Escultura").includes("A. Molde"));
  assert.equal(costStages("Óleo sobre lienzo o tabla").length, 8);
  assert.ok(!costStages("Óleo sobre lienzo o tabla").some((s) => /Molde|Fundición/.test(s)));
  assert.deepEqual(
    [...costStages("Vitral", "Arte")],
    ["Elaboración del arte", "Aprobación del arte", "Otros"],
  );
  assert.equal(
    changeCostProject(
      { projectId: "a", stage: "A. Molde", category: "Resina" },
      "b",
      "Óleo sobre lienzo o tabla",
    ).stage,
    "",
  );
  assert.ok(!costStages("Otro").includes("A. Molde"));
});
test("pagado, pendiente, acordado y costo son importes diferentes", () => {
  assert.match(financialAnswer("Cuánto le he pagado a Tulio en mano de obra", data).text, /200/);
  assert.match(financialAnswer("Cuánto le debo a Tulio", data).text, /800/);
  assert.match(financialAnswer("Total acordado a Tulio", data).text, /1[.,]000/);
  assert.match(
    financialAnswer("Cuánto ha costado la mano de obra del proyecto Obra Azul", data).text,
    /800/,
  );
  assert.equal(financialAnswer("Cuánto le he pagado a Tulio", data).sources.length, 1);
  assert.equal(
    financialAnswer("Muéstrame los pagos a Tulio", data).sources[0].tables[0].rows.length,
    1,
  );
});
test("no inventa pagos a partir de costos ni fechas de abonos", () => {
  assert.equal(
    financialAnswer("Cuánto le he pagado a Tulio", { ...data, purchases: [] }).kind,
    "missing",
  );
  assert.equal(financialAnswer("Cuánto debo a Pedro", data).kind, "missing");
  assert.equal(financialAnswer("Cuándo se le pagó a Tulio", data)?.kind, "missing");
  assert.equal(financialAnswer("Cuánto costó este proyecto", data)?.kind, "missing");
});
test("detalle posterior conserva la pregunta y los operativos no incluyen mano de obra", () => {
  assert.match(expandFinancialFollowup("Desglósamelo.", "Cuánto le he pagado a Tulio"), /Tulio/);
  const result = financialAnswer("Total de gastos operativos", {
    ...data,
    expenses: [
      {
        scope: "operating",
        amount: 12,
        projectId: "",
        supplier: "",
        category: "Internet",
        concept: "Internet",
      },
      { amount: 200, projectId: "p", supplier: "", category: "Materiales" },
    ],
  });
  assert.match(result.text, /12/);
  assert.doesNotMatch(result.text, /800|200/);
});

test("paneles de vidrio usa imagen, Fairis, transporte e instalación sin etapas de escultura", () => {
  assert.deepEqual(
    [...costStages("Paneles de vidrio")],
    [
      "Diseño de la imagen",
      "Imagen en alta calidad",
      "Producción en Fairis",
      "Transporte",
      "Instalación",
      "Otros",
    ],
  );
  assert.deepEqual(
    [...costStages("Paneles de vidrio", "Imagen")],
    ["Diseño de la imagen", "Imagen en alta calidad", "Otros"],
  );
  assert.deepEqual(
    [...costStages("Paneles de vidrio", "Transporte e instalación")],
    ["Transporte", "Instalación", "Otros"],
  );
  assert.equal(
    changeCostProject(
      { projectId: "a", category: "Resina", stage: "A. Molde" },
      "b",
      "Paneles de vidrio",
    ).stage,
    "",
  );
});

const financeData = {
  suppliers: [{ id: "s", name: "Tulio", company: "Taller Tulio" }],
  projects: [
    { id: "p", name: "ESCULTURAS DE SAN SEBASTIAN", code: "PRO-1", workType: "Escultura" },
    { id: "o", name: "Virgen Azul", code: "PRO-2", workType: "Óleo sobre lienzo o tabla" },
  ],
  purchases: [
    {
      id: "buy",
      supplierId: "s",
      projectId: "p",
      concept: "Mano de obra",
      total: 1000,
      paid: 200,
      date: "2026-09-01",
    },
  ],
  expenses: [
    {
      id: "e",
      projectId: "p",
      date: "2026-10-01",
      supplier: "Tulio",
      category: "Resina",
      stage: "A. Molde",
      amount: 100.15,
      concept: "Resina",
    },
    {
      id: "e2",
      projectId: "o",
      date: "2026-09-01",
      supplier: "",
      category: "Materiales",
      stage: "Pintura",
      amount: 50,
      concept: "Pintura",
    },
    {
      id: "op",
      projectId: "",
      date: "2026-10-02",
      supplier: "",
      category: "Internet",
      stage: "",
      scope: "operating",
      amount: 20,
      concept: "Internet",
    },
  ],
  laborEntries: [
    {
      id: "l",
      projectId: "p",
      date: "2026-10-01",
      person: "TULIO",
      stage: "D. Mano de obra",
      amount: 300,
    },
    { id: "l2", projectId: "o", date: "2026-09-02", person: "Tulio", stage: "Pintura", amount: 80 },
  ],
};
const ask = (q, options = {}) =>
  financialAnswer(q, financeData, { today: "2026-10-03", ...options });
test("preguntas naturales combinan tipo, proyecto parcial, persona y categorías", () => {
  for (const q of [
    "Cuánto he gastado en esculturas",
    "Cuál es el costo total de las esculturas",
    "Cuánto gasté en el proyecto San Sebastián",
    "Cuánto llevo gastado en San Sebastián",
  ]) {
    const a = ask(q);
    assert.equal(a.kind, "records", q + ": " + a.text);
    assert.match(a.text, /400[.,]15/);
    assert.equal(a.sources.length, 0);
  }
  assert.match(ask("Cuánto gasté en mano de obra de esculturas").text, /300/);
  assert.match(ask("Cuánto gasté en materiales de esculturas").text, /100[.,]15/);
  assert.match(ask("Cuánto le he dado a Tulio").text, /200/);
  assert.match(ask("Cuánto llevo pagando en esculturas").text, /200/);
  assert.match(ask("Cuánto he pagado en mano de obra en total").text, /200/);
  assert.match(ask("Cuánto le debo a Tulio").text, /800/);
  assert.match(ask("Cuánto gasté en mano de obra de esculturas de Tulio").text, /300/);
});
test("fechas filtran costos, incluyen operativos sin filtro de producción y no inventan fechas de pagos", () => {
  assert.match(ask("Cuánto gasté este mes").text, /420[.,]15/);
  assert.match(
    ask("Cuánto gasté en esculturas desde 2026-10-01 hasta 2026-10-03").text,
    /400[.,]15/,
  );
  assert.match(ask("Cuánto gasté en septiembre de 2026").text, /130/);
  assert.equal(ask("Cuánto pagué a Tulio este mes").kind, "missing");
  assert.equal(ask("Cuánto gasté desde 2026-10-05 hasta 2026-10-01").kind, "missing");
  assert.equal(ask("Cuánto gasté el 2026-02-30").kind, "missing");
  assert.match(ask("Cuánto gasté en esculturas en febrero").text, /No se encontraron/);
});
test("etapas, estados y filtros desconocidos nunca se ignoran", () => {
  assert.match(ask("Cuánto gasté en esculturas etapa A. Molde").text, /100[.,]15/);
  assert.equal(ask("Cuánto pagué en esculturas etapa A. Molde").kind, "missing");
  assert.equal(ask("Cuánto gasté en esculturas estado pagado").kind, "missing");
  assert.equal(ask("Cuánto gasté en esculturas de Pedro").kind, "missing");
  assert.equal(ask("Cuánto gasté en esculturas transporte").kind, "missing");
});
test("detalle conserva filtros pero vuelve a sumar datos actuales", () => {
  const first = ask("Cuánto he gastado en esculturas");
  const detail = financialAnswer(
    "Desglósamelo.",
    { ...financeData, expenses: [] },
    { previous: first.financialQuery, today: "2026-10-03" },
  );
  assert.match(detail.text, /300/);
  assert.equal(detail.sources[0].tables[0].rows.length, 1);
  assert.match(ask("Cuánto me ha costado", { previous: first.financialQuery }).text, /400[.,]15/);
  assert.equal(ask("Cuánto me ha costado").kind, "missing");
  assert.ok(ask("¿De dónde sale?", { previous: first.financialQuery }).sources.length);
});

const { financialPeriod, localToday, queryFinancial } = load(
  resolve("src/lib/valverde/financial-query.ts"),
);
const ledgerData = {
  ...data,
  supplierPayments: [
    { id: "old", purchaseId: "c", date: "", amount: 200, kind: "historical" },
    { id: "before", purchaseId: "c", date: "2026-10-04", amount: 11, kind: "payment" },
    { id: "monday", purchaseId: "c", date: "2026-10-05", amount: 25.1, kind: "payment" },
    { id: "thursday", purchaseId: "c", date: "2026-10-08", amount: 14.2, kind: "payment" },
    { id: "after", purchaseId: "c", date: "2026-10-09", amount: 9, kind: "payment" },
  ],
};
test("pagos del 5 al 8 octubre sin proveedor suma solo abonos fechados y muestra tabla", () => {
  for (const q of [
    "Consultar todos los pagos realizados del 5 al 8 de octubre de 2026",
    "¿Cuánto he pagado esta semana?",
    "Pagos del 2026-10-05 al 2026-10-08",
    "Pagos entre 05/10/2026 y 08/10/2026",
  ]) {
    const a = financialAnswer(q, ledgerData, { today: "2026-10-08" });
    assert.equal(a.kind, "records", a.text);
    assert.match(a.text, /39[.,]30/);
    assert.equal(a.sources[0].tables[0].rows.length, 2);
    assert.equal(a.sources[0].tables[0].columns[3], "Fecha del pago");
    assert.match(a.text, /200.00.*sin fecha/);
  }
});
test("pagos combinan persona, proyecto y categoría", () => {
  const a = financialAnswer(
    "Cuánto pagué a Tulio en mano de obra del proyecto Obra Azul del 5 al 8 de octubre de 2026",
    ledgerData,
  );
  assert.equal(a.kind, "records", a.text);
  assert.match(a.text, /39[.,]30/);
});
test("sin pagos no inventa cero confirmado y errores técnicos conservan causa", () => {
  const a = financialAnswer(
    "Pagos esta semana",
    { ...data, supplierPayments: [] },
    { today: "2026-10-08" },
  );
  assert.match(a.text, /No se encontraron pagos/);
  const b = financialAnswer(
    "Pagos esta semana",
    { ...data, supplierPaymentsError: "Permiso denegado 42501" },
    { today: "2026-10-08" },
  );
  assert.match(b.text, /Permiso denegado 42501/);
});
test("Guayaquil cambia día a las 05 UTC y semana empieza lunes", () => {
  assert.equal(localToday(new Date("2026-10-09T01:00:00Z")), "2026-10-08");
  assert.equal(financialPeriod("esta semana", "2026-10-08").from, "2026-10-05");
  assert.equal(financialPeriod("semana pasada", "2026-10-08").from, "2026-09-28");
  assert.ok(financialPeriod("del 31 al 32 de febrero de 2026", "2026-10-08").error);
});
test("consultas bancarias con quiénes, rango sin año y saldo actual", () => {
  for (const q of [
    "Cuánto pagué esta semana y a quiénes",
    "Muéstrame los pagos realizados entre el 5 y el 8 de octubre",
  ]) {
    const a = financialAnswer(q, ledgerData, { today: "2026-10-08" });
    assert.equal(a.kind, "records", a.text);
    assert.match(a.text, /39[.,]30/);
  }
  const a = financialAnswer("Cuánto le he abonado a Tulio este mes y cuánto le debo", ledgerData, {
    today: "2026-10-08",
  });
  assert.equal(a.kind, "records", a.text);
  assert.match(a.text, /50[.,]30/);
  assert.match(a.text, /Saldo pendiente actual.*800/);
});
const { paymentHistory, paymentPeriod } = load(resolve("src/lib/payment-history.ts"));
test("historial comparte total con IA, saldos no se duplican y conserva históricos", () => {
  const before = JSON.stringify(ledgerData);
  const r = paymentHistory(ledgerData, "2026-10-05", "2026-10-08");
  assert.equal(r.total, 39.3);
  assert.equal(r.rows.length, 2);
  assert.equal(r.suppliers.length, 1);
  assert.equal(r.suppliers[0].pending, 800);
  assert.equal(r.pendingTotal, 800);
  assert.equal(r.historicalTotal, 200);
  assert.equal(JSON.stringify(ledgerData), before);
  assert.equal(paymentHistory(ledgerData, "2027-01-01", "2027-01-31").total, 0);
  assert.equal(paymentPeriod("Hoy", "", "", "2026-10-08").from, "2026-10-08");
  assert.equal(paymentPeriod("Esta semana", "", "", "2026-10-08").from, "2026-10-05");
  assert.equal(paymentPeriod("Este mes", "", "", "2026-10-08").from, "2026-10-01");
  assert.ok(paymentPeriod("Personalizado", "", "").error);
  assert.ok(paymentPeriod("Personalizado", "2026-10-09", "2026-10-05").error);
  assert.ok(paymentPeriod("Personalizado", "2026-02-30", "2026-03-01").error);
  assert.equal(paymentPeriod("Personalizado", "2026-10-05", "2026-10-08").to, "2026-10-08");
});
test("frases equivalentes de pagos y saldos mantienen filtro y total", () => {
  const phrases = [
    "Dame los pagos de la semana del 5 al 8 de octubre, con nombres de proveedores y saldos",
    "Dame los pagos del 5 al 8 de octubre de 2026 con nombres y saldos",
    "Dame los pagos de esta semana",
    "Pagos del 5 al 8 de octubre",
    "¿Cuánto pagué del cinco al ocho?",
  ];
  for (const q of phrases) {
    const a = financialAnswer(q, ledgerData, { today: "2026-10-08" });
    assert.equal(a.kind, "records", a?.text);
    assert.match(a.text, /39[.,]30/);
    assert.equal(a.financialQuery.from, "2026-10-05");
    assert.equal(a.financialQuery.to, "2026-10-08");
  }
  for (const q of [
    "Dame los abonos realizados a Tulio",
    "Dame los pagos con nombres y saldos",
    "Muéstrame las cuentas por pagar",
    "Cuánto debo a mis proveedores",
  ])
    assert.equal(financialAnswer(q, ledgerData, { today: "2026-10-08" }).kind, "records", q);
});
test("anular libera deuda pero conserva pagos y original", () => {
  const d = {
    ...ledgerData,
    purchases: ledgerData.purchases.map((p) => ({ ...p, cancelledAt: "2026-10-08" })),
  };
  assert.equal(queryFinancial(d, { metric: "pending" }).total, 0);
  assert.equal(
    queryFinancial(d, { metric: "paid", from: "2026-10-05", to: "2026-10-08" }).total,
    39.3,
  );
  assert.equal(paymentHistory(d, "2026-10-05", "2026-10-08").pendingTotal, 0);
});

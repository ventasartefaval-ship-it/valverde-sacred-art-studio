import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cache = new Map();
function load(path) {
  if (cache.has(path)) return cache.get(path).exports;
  const module = { exports: {} };
  cache.set(path, module);
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(
    code,
    { module, exports: module.exports, require: (id) => load(resolve(dirname(path), `${id}.ts`)) },
    { filename: path },
  );
  return module.exports;
}
const { answerQuestion } = load(resolve(root, "src/lib/valverde/assistant.ts"));
const { searchKnowledge, validateKnowledge } = load(resolve(root, "src/lib/valverde/knowledge.ts"));
const entry = {
  id: "entry-1",
  title: "Burbujas en resina",
  category: "Calidad",
  content: "Contenido registrado por el taller.",
  context: "Solo para el material documentado",
  tags: ["resina", "burbujas"],
  source: "Bitácora de ensayo",
  author: "Autora de prueba",
  knowledge_date: "2026-09-26",
  status: "Validado",
  created_at: "2026-09-26",
  updated_at: "2026-09-26",
};
const context = { scope: "taller", records: [], knowledge: [], loading: false, error: null };
const record = {
  id: "sheet:sheet-1",
  title: "Virgen 160 cm",
  module: "Fichas técnicas",
  href: "/moldes",
  text: "Costo registrado: 300",
  searchText: "Virgen",
};

test("sin fichas no inventa 900, precios ni reglas", () => {
  for (const q of [
    "¿Cuánto cuesta producir una Virgen de 160 cm?",
    "¿A cuánto debería vender?",
    "¿A qué precio debo vender si la venta la hace Chiara?",
  ]) {
    const result = answerQuestion(q, context);
    assert.equal(result.kind, "missing");
    assert.equal(result.sources.length, 0);
    assert.doesNotMatch(result.text, /900|×3/);
  }
});
test("no selecciona primera ficha para una obra inexistente", () => {
  assert.equal(answerQuestion("Cristo 180 cm", { ...context, records: [record] }).kind, "missing");
});
test("fuente exacta y contenido registrado sin completar la respuesta", () => {
  const result = answerQuestion("Virgen 160 cm", { ...context, records: [record] });
  assert.equal(result.sources[0].text, record.text);
  assert.equal(result.sources[0].href, "/moldes");
});
test("varias coincidencias se presentan como ambiguas", () => {
  const result = answerQuestion("Virgen", {
    ...context,
    records: [record, { ...record, id: "sheet:other", title: "Virgen 80 cm" }],
  });
  assert.equal(result.sources.length, 2);
  assert.match(result.text, /varias coincidencias/);
});
test("datos cargando o con error no generan conclusiones", () => {
  assert.match(answerQuestion("Resumen de cobros", { ...context, loading: true }).text, /cargando/);
  assert.match(
    answerQuestion("Resumen de cobros", { ...context, error: "offline", records: [record] }).text,
    /No pude consultar/,
  );
});
test("no confunde período pedido con resumen actual", () => {
  const summary = { ...record, id: "summary:caja", title: "Resumen de flujo de caja" };
  assert.equal(
    answerQuestion("Resumen de flujo de caja de agosto", { ...context, records: [summary] }).kind,
    "missing",
  );
});
test("consulta natural soportada conserva su fuente", () => {
  const summary = { ...record, id: "summary:cobros", title: "Resumen de cobros" };
  assert.equal(
    answerQuestion("¿Cuánto dinero tengo pendiente por cobrar?", { ...context, records: [summary] })
      .sources[0].id,
    summary.id,
  );
});
test("Cerebro vacío o solo con borradores reconoce falta de respaldo", () => {
  for (const knowledge of [[], [{ ...entry, status: "Borrador" }]]) {
    const result = answerQuestion("Burbujas en resina", {
      ...context,
      scope: "cerebro",
      knowledge,
    });
    assert.equal(result.kind, "missing");
    assert.equal(result.sources.length, 0);
  }
});
test("conocimiento incluye fuente y contexto exactos", () => {
  const result = answerQuestion("Burbujas en resina", {
    ...context,
    scope: "cerebro",
    knowledge: [entry],
  });
  assert.equal(result.kind, "knowledge");
  assert.match(result.sources[0].text, /Bitácora de ensayo/);
  assert.match(result.sources[0].text, /Solo para el material documentado/);
  assert.equal(result.sources[0].href, "/cerebro-valverde#entrada-entry-1");
});
test("separación de fuentes: taller no consulta Cerebro ni viceversa", () => {
  assert.equal(
    answerQuestion("Burbujas en resina", { ...context, knowledge: [entry] }).kind,
    "missing",
  );
  assert.equal(
    answerQuestion("Virgen 160 cm", { ...context, scope: "cerebro", records: [record] }).kind,
    "missing",
  );
});
test("búsqueda tolera acentos pero exige términos relevantes", () => {
  assert.equal(searchKnowledge([entry], "BÚRBÚJAS resina").length, 1);
  assert.equal(searchKnowledge([entry], "restauración óleo craquelado").length, 0);
  assert.equal(searchKnowledge([entry], "¿Qué puedo hacer?").length, 0);
});
test("fuentes contradictorias se mantienen separadas", () => {
  const result = answerQuestion("Burbujas resina", {
    ...context,
    scope: "cerebro",
    knowledge: [entry, { ...entry, id: "entry-2", content: "Otra experiencia diferente." }],
  });
  assert.equal(result.sources.length, 2);
  assert.match(result.text, /diferencias entre fuentes/);
});
test("validación requiere contenido y respaldo para Validado", () => {
  assert.ok(validateKnowledge({ ...entry, title: " " }));
  assert.ok(validateKnowledge({ ...entry, content: " " }));
  assert.ok(validateKnowledge({ ...entry, source: " " }));
  assert.equal(validateKnowledge({ ...entry, status: "Borrador", source: "" }), null);
  assert.equal(validateKnowledge(entry), null);
});

test("no devuelve una ficha de otra medida", () => {
  const result = answerQuestion("Virgen 180 cm", { ...context, records: [record] });
  assert.equal(result.kind, "missing");
  assert.equal(result.sources.length, 0);
});

test("acepta exactamente las seis categorías de administración", () => {
  for (const category of ["Procedimiento", "Error", "Precios", "Calidad", "Ventas", "Clientes"]) {
    assert.equal(validateKnowledge({ ...entry, category }), null);
  }
  for (const category of [
    "Experiencia",
    "Solución",
    "Regla aprendida",
    "Criterio técnico",
    "Otra",
  ]) {
    assert.ok(validateKnowledge({ ...entry, category }));
  }
});
test("fecha y autor obligatorios sin fechas imposibles", () => {
  assert.ok(validateKnowledge({ ...entry, author: " " }));
  for (const knowledge_date of ["", "2026-02-30", "2026-13-01", "ayer"]) {
    assert.ok(validateKnowledge({ ...entry, knowledge_date }));
  }
});
test("conocimientos históricos incompletos no son evidencia aunque digan Validado", () => {
  for (const invalid of [
    { ...entry, author: "" },
    { ...entry, category: "Experiencia" },
    { ...entry, knowledge_date: "" },
  ]) {
    const result = answerQuestion("Burbujas resina", {
      ...context,
      scope: "cerebro",
      knowledge: [invalid],
    });
    assert.equal(result.kind, "missing");
  }
});
test("retirar validación o eliminar deja de aportar fuentes en nuevas consultas", () => {
  const ctx = { ...context, scope: "cerebro", knowledge: [entry] };
  assert.equal(answerQuestion("Burbujas resina", ctx).kind, "knowledge");
  assert.equal(
    answerQuestion("Burbujas resina", { ...ctx, knowledge: [{ ...entry, status: "Borrador" }] })
      .kind,
    "missing",
  );
  assert.equal(answerQuestion("Burbujas resina", { ...ctx, knowledge: [] }).kind, "missing");
});

test("consultas administrativas usan registros aunque Cerebro esté vacío", () => {
  const seller = {
    ...record,
    id: "seller:s1",
    title: "Chiara",
    searchText: "",
    text: "Pendiente: $658,50",
    module: "Vendedores y Comisiones",
  };
  for (const question of [
    "¿Cuánto debo a Chiara en comisiones?",
    "Pagos de Chiara",
    "Comisiones pendientes de Chiara",
  ]) {
    const result = answerQuestion(question, { ...context, records: [seller] });
    assert.equal(result.kind, "records");
    assert.equal(result.sources[0].text, seller.text);
  }
  assert.equal(
    answerQuestion("Comisiones de Juan", { ...context, records: [seller] }).kind,
    "missing",
  );
  assert.equal(
    answerQuestion("Pagos de Chiara del mes pasado", { ...context, records: [seller] }).kind,
    "missing",
  );
  assert.equal(
    answerQuestion("Pagos de Chiara", { ...context, scope: "cerebro", records: [seller] }).kind,
    "missing",
  );
});
test("resúmenes administrativos tienen fuentes propias", () => {
  for (const [question, title] of [
    ["¿Qué vendedores tengo?", "Resumen de vendedores"],
    ["¿Qué pagos se han realizado?", "Resumen de pagos"],
    ["¿Qué proyectos tengo?", "Resumen de proyectos"],
    ["¿Qué cuentas tengo pendientes?", "Cuentas pendientes"],
  ]) {
    const result = answerQuestion(question, {
      ...context,
      records: [{ ...record, id: "summary:admin", title }],
    });
    assert.equal(result.kind, "records");
    assert.equal(result.sources[0].title, title);
  }
});

test("preguntas reales del usuario se dirigen al taller aunque seleccione Cerebro", () => {
  const { resolveQueryScope } = load(resolve(root, "src/lib/valverde/assistant.ts"));
  const seller = {
    ...record,
    id: "seller:s1",
    title: "Chiara",
    searchText: "",
    text: "Pendiente: $658,50",
  };
  for (const q of [
    "HOLA CUANTON SE LE DEBE A CHIARA DE COMISIONES ATRASADAS",
    "CUANTO SE LE DEBE A CHIARA EN COMISIONES",
  ]) {
    const scope = resolveQueryScope(q, "cerebro");
    assert.equal(scope, "taller");
    assert.equal(
      answerQuestion(q, { ...context, scope, records: [seller] }).sources[0].title,
      "Chiara",
    );
  }
  assert.equal(resolveQueryScope("Reglas de comisiones", "cerebro"), "cerebro");
  assert.equal(resolveQueryScope("Procedimiento de pagos", "cerebro"), "cerebro");
});

test("consulta total y saldo de cliente en datos del taller", () => {
  const { resolveQueryScope } = load(resolve(root, "src/lib/valverde/assistant.ts"));
  const records = [
    { ...record, id: "summary:clientes-deudores", title: "Cuentas por cobrar por cliente" },
    {
      ...record,
      id: "client:CLI-1",
      title: "Ana Perez",
      text: "Saldo total por cobrar: $205,50",
      searchText: "",
    },
  ];
  assert.equal(resolveQueryScope("Cuánto debe cada cliente", "cerebro"), "taller");
  assert.equal(
    answerQuestion("Cuánto debe cada cliente", { ...context, records }).sources[0].id,
    "summary:clientes-deudores",
  );
  assert.equal(
    answerQuestion("Cuánto me debe el cliente Ana Perez", { ...context, records }).sources[0].id,
    "client:CLI-1",
  );
  assert.equal(
    answerQuestion("Cuánto debe el cliente Desconocido", { ...context, records }).kind,
    "missing",
  );
});

test("separa comisiones históricas y de proyectos sin asumir vendedor", () => {
  const records = ["historical", "projects", "both"].flatMap((commissionGroup) =>
    [undefined, "Chiara"].map((sellerName) => ({
      ...record,
      id: "summary:split:" + commissionGroup + sellerName,
      title: "Desglose",
      commissionGroup,
      sellerName,
    })),
  );
  for (const [q, group, seller] of [
    ["Cuánto me deben de comisiones históricas atrasadas", "historical", undefined],
    ["Cuánto debo a Chiara de comisiones de nuevos proyectos", "projects", "Chiara"],
    [
      "Dame las comisiones históricas y de nuevos proyectos especificando cada proyecto",
      "both",
      undefined,
    ],
  ]) {
    const answer = answerQuestion(q, { ...context, records });
    assert.equal(answer.kind, "records");
    assert.equal(answer.sources[0].commissionGroup, group);
    assert.equal(answer.sources[0].sellerName, seller);
  }
  assert.equal(
    answerQuestion("Comisiones históricas de Pedro", { ...context, records }).kind,
    "missing",
  );
  assert.equal(
    answerQuestion("Comisiones históricas de septiembre", { ...context, records }).kind,
    "missing",
  );
});

test("listado de cuentas por pagar reconoce abreviaturas sin ignorar filtros", () => {
  const { resolveQueryScope } = load(resolve(root, "src/lib/valverde/assistant.ts"));
  const records = [{ ...record, id: "summary:cuentas-pagar", title: "Cuentas por pagar" }];
  for (const q of [
    "HAZME UN LISTADO DE LA CTAS POR PAGAR",
    "HAZME UN LISTADO DE CTAS X PAGAR",
    "Dame una lista de las cuentas por pagar",
    "Cuáles son las cuentas por pagar",
    "Cuentas por pagar",
  ]) {
    assert.equal(resolveQueryScope(q, "cerebro"), "taller");
    assert.equal(answerQuestion(q, { ...context, records }).sources[0].id, "summary:cuentas-pagar");
  }
  assert.equal(
    answerQuestion("Cuentas por pagar de agosto", { ...context, records }).kind,
    "missing",
  );
  assert.equal(
    answerQuestion("Cuentas por pagar a Pedro", { ...context, records }).kind,
    "missing",
  );
});

test("cuentas por cobrar por proyecto reconoce listado y abreviaturas", () => {
  const { resolveQueryScope } = load(resolve(root, "src/lib/valverde/assistant.ts"));
  const records = [
    { ...record, id: "summary:proyectos-por-cobrar", title: "Cuentas por cobrar por proyecto" },
  ];
  for (const q of [
    "Hazme un listado de cuentas por cobrar por proyecto",
    "HAZME UN LISTADO DE CUENTAS X COBRAR POR PROYECTO",
    "  ¿Dame las CTAS X COBRAR X PROYECTO?  ",
    "Dame las ctas por cobrar por proyectos",
    "Cuentas por cobrar por proyecto",
  ]) {
    assert.equal(resolveQueryScope(q, "cerebro"), "taller");
    assert.equal(answerQuestion(q, { ...context, records }).sources[0].id, records[0].id);
  }
  assert.equal(
    answerQuestion("Cuentas por cobrar por proyecto de agosto", { ...context, records }).kind,
    "missing",
  );
  for (const q of ["Cuentas x cobrar x proyecto de agosto", "Cuentas x cobrar del cliente Pedro"]) {
    assert.equal(answerQuestion(q, { ...context, records }).kind, "missing");
  }
});

test('consulta medidas en notas por apellido sin atribuirlas a otra obra',()=>{
 const {resolveQueryScope}=load(resolve(root,'src/lib/valverde/assistant.ts'));
 const records=[{...record,id:'client:arauz',title:'OSWALDO ARAUZ',dimensionReference:'OSWALDO ARAUZ',dimensionContent:'Notas del cliente: Obra de réplica del Corazón de Jesús 40x60cm'}];
 const q='Cuáles son las medidas del cuadro que contrató el señor Arauz';
 assert.equal(resolveQueryScope(q,'cerebro'),'taller');
 const answer=answerQuestion(q,{...context,records});
 assert.equal(answer.kind,'records');assert.match(answer.sources[0].text,/40x60cm/);
 assert.equal(answerQuestion('Medidas del cuadro de Pedro',{...context,records}).kind,'missing');
 assert.equal(answerQuestion('Medidas del cuadro de Arauz',{...context,records:[{...records[0],dimensionContent:'Pagó 130 y 140'}]}).kind,'missing');
});

test('comisiones por palabras clave admite verbos y Kiara/Chiara sin perder filtros',()=>{
 const records=['historical','projects','both'].flatMap(commissionGroup=>[undefined,'Chiara','Pedro'].map(sellerName=>({...record,id:`${commissionGroup}:${sellerName}`,title:'Desglose',commissionGroup,sellerName})));
 for(const verb of ['Dámelas','Búscamelas','Muéstrame','Quiero ver','Por favor necesito consultar','Tráeme']) {
  for(const name of ['Kiara','Chiara']) {
   for(const [topic,group] of [['históricas','historical'],['de proyecto','projects'],['históricas y de proyectos','both']]) {
    const answer=answerQuestion(`${verb}, comisiones ${topic} de ${name}`,{...context,records});
    assert.equal(answer.sources[0]?.sellerName,'Chiara');assert.equal(answer.sources[0]?.commissionGroup,group);
   }
  }
 }
 for(const q of ['Comisiones históricas de Ana búscamelas','Comisiones de proyectos de Kiara y Pedro','Comisiones históricas de Kiara de septiembre','Comisiones históricas de Kiara mayores a 100'])assert.equal(answerQuestion(q,{...context,records}).kind,'missing');
 const collision=[...records,{...record,id:'other',title:'Desglose',commissionGroup:'historical',sellerName:'Kiara'}];
 assert.equal(answerQuestion('Comisiones históricas de Kiara',{...context,records:collision}).kind,'missing');
});

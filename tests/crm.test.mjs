import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import ts from "typescript";

function load(path, require = () => ({})) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { module, exports: module.exports, require, Date, Intl, JSON, Number, Object, String, Error },
  );
  return module.exports;
}
const m = load("src/lib/crm/model.ts");
const today = "2026-11-01";
const base = () => ({
  ...m.blankOpportunity(),
  contact_name: "Contacto de prueba",
  artwork: "Medallón Sagrada Familia",
  amount: 285,
  next_action: "Responder medidas y acabado",
  next_follow_up: today,
});
test("Una consulta con precio no cuenta como venta; los importes desconocidos siguen visibles", () => {
  const a = { ...base(), id: "a", stage: "Consulta" };
  const b = { ...base(), id: "b", stage: "Interesado", amount: null };
  const result = m.crmSummary([a, b], "2026-11");
  assert.equal(result.wonValue, 0);
  assert.equal(result.wonCount, 0);
  assert.equal(result.openValue, 285);
  assert.equal(result.unpriced, 1);
});
test("Una reserva requiere anticipo real de referencia, fecha y confirmación", () => {
  assert.throws(
    () => m.normalizeOpportunity({ ...base(), stage: "Reserva con abono" }, today),
    /anticipo/,
  );
  assert.throws(
    () =>
      m.normalizeOpportunity(
        { ...base(), stage: "Reserva con abono", deposit_amount: 142.5 },
        today,
      ),
    /fecha/,
  );
  const row = m.normalizeOpportunity(
    {
      ...base(),
      stage: "Reserva con abono",
      deposit_amount: 142.5,
      deposit_on: today,
      confirmation_note: "Referencia de transferencia confirmada",
    },
    today,
  );
  assert.equal(row.deposit_amount, 142.5);
  assert.equal(m.crmSummary([{ ...row, id: "a" }], "2026-11").wonValue, 0);
});
test("Los cierres pertenecen al mes de aceptación y archivar no borra la venta histórica", () => {
  const confirmed = {
    ...base(),
    stage: "Venta confirmada",
    amount: 370,
    closed_on: "2026-11-01",
    confirmation_note: "Pedido aceptado por el cliente",
  };
  assert.throws(
    () => m.normalizeOpportunity({ ...confirmed, confirmation_note: "" }, today),
    /aceptó/,
  );
  const rows = [
    { ...confirmed, id: "a", archived: true },
    { ...confirmed, id: "b", amount: 6000, closed_on: "2026-10-31" },
  ];
  assert.equal(m.crmSummary(rows, "2026-11").wonValue, 370);
  assert.equal(m.crmSummary(rows, "2026-10").wonValue, 6000);
  assert.equal(m.crmSummary(rows, "2026-11").openValue, 0);
});
test("No se aceptan abonos superiores al precio, números no finitos ni redondeos silenciosos", () => {
  for (const amount of [NaN, Infinity, -1, 285.005, 100000001])
    assert.throws(() => m.normalizeOpportunity({ ...base(), amount }, today));
  assert.throws(
    () =>
      m.normalizeOpportunity(
        { ...base(), deposit_amount: 300, deposit_on: today, confirmation_note: "Transferencia" },
        today,
      ),
    /superar/,
  );
});
test("Fechas válidas, zona de Ecuador y seguimiento obligatorio en oportunidades abiertas", () => {
  assert.equal(m.ecuadorToday(new Date("2026-11-01T02:00:00Z")), "2026-10-31");
  assert.equal(m.ecuadorToday(new Date("2026-11-01T05:01:00Z")), "2026-11-01");
  assert.throws(
    () => m.normalizeOpportunity({ ...base(), next_follow_up: "2026-02-31" }, today),
    /fechas/,
  );
  assert.throws(
    () => m.normalizeOpportunity({ ...base(), next_action: "" }, today),
    /próximo paso/,
  );
  assert.throws(
    () => m.normalizeOpportunity({ ...base(), last_contact_on: "2026-11-02" }, today),
    /futura/,
  );
  assert.equal(m.followUpState({ ...base(), next_follow_up: "2026-10-31" }, today), "Vencido");
  assert.equal(m.followUpState(base(), today), "Hoy");
  assert.equal(m.followUpState({ ...base(), archived: true }, today), null);
});
test("Cerrar como no concretado exige motivo y reabrir limpia la fecha de venta", () => {
  assert.throws(
    () => m.normalizeOpportunity({ ...base(), stage: "No concretado" }, today),
    /por qué/,
  );
  const row = m.normalizeOpportunity({ ...base(), closed_on: "2026-10-31" }, today);
  assert.equal(row.closed_on, null);
});
test("El acceso a WhatsApp solo prepara un texto y normaliza los celulares de Ecuador", () => {
  assert.equal(m.whatsappContact("099 123 4567"), "593991234567");
  assert.equal(m.whatsappContact("+593 99 123 4567"), "593991234567");
  assert.equal(m.whatsappContact("123"), null);
  assert.match(m.followUpMessage(base()), /Sagrada Familia/);
});
function repoHarness(mode) {
  let rpcCalls = 0,
    reads = 0;
  const row = { ...base(), id: "one", version: 1, amount: "285.00", deposit_amount: "0.00" };
  let payload;
  const db = {
    async rpc(_name, params) {
      rpcCalls++;
      payload = {
        value: params.p_value,
        activity: params.p_activity,
        expected_version: params.p_expected_version,
      };
      if (mode === "validation")
        return {
          error: { code: "P0001", message: "La oportunidad cambió en otro dispositivo." },
          data: null,
        };
      if (mode === "missing") return { error: { code: "PGRST202" }, data: null };
      throw new Error("Response lost after commit");
    },
    from(table) {
      assert.equal(table, "crm_operations");
      const query = {
        select() {
          return query;
        },
        eq() {
          return query;
        },
        async maybeSingle() {
          reads++;
          return mode === "recovered"
            ? { data: { opportunity_id: "one", payload, result: row }, error: null }
            : { data: null, error: { code: "NETWORK" } };
        },
      };
      return query;
    },
  };
  const repo = load("src/lib/crm/repo.ts", (path) =>
    path.includes("supabase") ? { supabase: db } : m,
  );
  return { ...repo, counts: () => ({ rpcCalls, reads }) };
}
test("Una respuesta perdida se verifica por la misma operación; nunca se escribe de nuevo automáticamente", async () => {
  const h = repoHarness("recovered");
  const row = await h.saveCrmOpportunity({
    id: "one",
    request_id: "request",
    expected_version: null,
    value: base(),
    activity: null,
  });
  assert.equal(row.id, "one");
  assert.equal(row.amount, 285);
  assert.deepEqual(h.counts(), { rpcCalls: 1, reads: 1 });
});
test("Un guardado sin confirmación conserva el estado incierto; un conflicto no se oculta como éxito", async () => {
  const uncertain = repoHarness("offline");
  await assert.rejects(
    uncertain.saveCrmOpportunity({
      id: "one",
      request_id: "request",
      expected_version: null,
      value: base(),
      activity: null,
    }),
    /confirmar el guardado/,
  );
  assert.equal(uncertain.counts().rpcCalls, 1);
  const conflict = repoHarness("validation");
  await assert.rejects(
    conflict.saveCrmOpportunity({
      id: "one",
      request_id: "request",
      expected_version: 1,
      value: base(),
      activity: null,
    }),
    /otro dispositivo/,
  );
  assert.equal(conflict.counts().reads, 0);
});
test("Falta de activación se diferencia de un error de red", async () => {
  const h = repoHarness("missing");
  await assert.rejects(
    h.saveCrmOpportunity({
      id: "one",
      request_id: "request",
      expected_version: null,
      value: base(),
      activity: null,
    }),
    /activar/,
  );
  assert.equal(h.counts().reads, 0);
});
test("Una nueva consulta entre páginas no duplica oportunidades ni infla los totales", async () => {
  const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  let source = Array.from({ length: 401 }, (_, i) => ({
    ...base(),
    id: id(i + 1),
    version: 1,
    amount: 1,
    created_at: "2026-11-01T12:00:00+00:00",
  }));
  let calls = 0;
  const db = {
    from(table) {
      assert.equal(table, "crm_opportunities");
      let boundary = null,
        size;
      const query = {
        select() {
          return query;
        },
        order() {
          return query;
        },
        limit(value) {
          size = value;
          return query;
        },
        or(value) {
          boundary = value.match(/id\.lt\.([a-f0-9-]+)/)[1];
          return query;
        },
        then(resolve) {
          calls++;
          if (calls === 2)
            source.push({
              ...base(),
              id: id(1000),
              version: 1,
              amount: 99,
              created_at: "2026-11-01T12:00:00+00:00",
            });
          const data = source
            .filter((row) => !boundary || row.id < boundary)
            .sort((a, b) => b.id.localeCompare(a.id))
            .slice(0, size);
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      return query;
    },
  };
  const repo = load("src/lib/crm/repo.ts", (path) =>
    path.includes("supabase") ? { supabase: db } : m,
  );
  const rows = await repo.loadOpportunities();
  assert.equal(rows.length, 401);
  assert.equal(new Set(rows.map((row) => row.id)).size, 401);
  assert.equal(m.crmSummary(rows, "2026-11").openValue, 401);
  assert.equal(calls, 3);
});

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
    { module, exports: module.exports, require, Date, Intl, JSON, Number, Object, String, Error, Map },
  );
  return module.exports;
}
const J = (v) => JSON.parse(JSON.stringify(v));
const model = load("src/lib/crm/model.ts");
const f = load("src/lib/crm/follow-ups.ts", () => model);
const today = "2026-11-03";
const opp = (id, extra) => ({
  ...model.blankOpportunity(),
  id,
  contact_name: id,
  artwork: "Medallón",
  stage: "Consulta",
  ...extra,
});

test("Agrupa vencidos, hoy, próximos 7 días y sin fecha; excluye cerradas y archivadas", () => {
  const g = f.groupFollowUps(
    [
      opp("v", { next_follow_up: "2026-11-02" }),
      opp("h", { next_follow_up: today }),
      opp("p", { next_follow_up: "2026-11-10" }),
      opp("l", { next_follow_up: "2026-11-11" }),
      opp("s", { next_follow_up: null }),
      opp("ganada", { next_follow_up: "2026-11-01", stage: "Venta confirmada" }),
      opp("perdida", { next_follow_up: "2026-11-01", stage: "No concretado" }),
      opp("arch", { next_follow_up: "2026-11-01", archived: true }),
    ],
    today,
  );
  assert.deepEqual(
    J([g.overdue, g.today, g.upcoming, g.later, g.noDate].map((x) => x.map((o) => o.id))),
    [["v"], ["h"], ["p"], ["l"], ["s"]],
  );
});

test("Un teléfono 09… y su forma 593… encuentran la misma ficha", () => {
  const clients = [{ id: "c1", name: "Ana", phone: "", whatsapp: "099 123 4567" }];
  assert.equal(f.findClient({ client_id: null, phone: "+593991234567" }, clients)?.id, "c1");
  assert.equal(f.findClient({ client_id: null, phone: "0987654321" }, clients), null);
});

test("Los teléfonos repetidos se informan, no se fusionan", () => {
  const dupes = f.duplicatePhones([
    { id: "a", name: "A", phone: "0991234567", whatsapp: "" },
    { id: "b", name: "B", phone: "", whatsapp: "593991234567" },
    { id: "c", name: "C", phone: "0980000000", whatsapp: "" },
  ]);
  assert.deepEqual(J(dupes), ["593991234567"]);
});

test("Interesados muestran obra, último mensaje, estado y ficha", () => {
  const leads = f.whatsappLeads(
    [
      { id: "w1", name: "Ana", customer_id: "593991234567", opportunity_id: "o1", mode: "automatic", needs_attention: false, requested_piece: null, latest_at: "2026-11-03T15:00:00Z" },
    ],
    [opp("o1", { contact_name: "Ana", phone: "593991234567", stage: "Interesado" })],
    [{ id: "c1", name: "Ana", phone: "0991234567", whatsapp: "" }],
  );
  assert.equal(leads[0].stage, "Interesado");
  assert.equal(leads[0].artwork, "Medallón");
  assert.equal(leads[0].lastMessageAt, "2026-11-03T15:00:00Z");
  assert.equal(leads[0].client?.id, "c1");
});

test("Un seguimiento se detiene si el cliente respondió, compró o pidió no recibir mensajes", () => {
  const planned = "2026-11-03T10:00:00Z";
  const c = (mode, latest_at) => ({ mode, latest_at });
  assert.equal(f.followUpStopReason(opp("x"), c("automatic", "2026-11-03T11:00:00Z"), planned), "Cliente respondió");
  assert.equal(f.followUpStopReason(opp("x", { stage: "Venta confirmada" }), null, planned), "Venta confirmada");
  assert.equal(f.followUpStopReason(opp("x"), c("stopped", "2026-11-01T00:00:00Z"), planned), "Pidió no recibir mensajes");
  assert.equal(f.followUpStopReason(opp("x"), c("human", "2026-11-01T00:00:00Z"), planned), "Atención personal");
  assert.equal(f.followUpStopReason(opp("x"), c("automatic", "2026-11-01T00:00:00Z"), planned), null);
});

const tpl = load("src/lib/crm/follow-up-templates.ts");
test("Las plantillas sugeridas no inventan urgencias ni prometen disponibilidad", () => {
  for (const t of tpl.SUGGESTED_TEMPLATES) assert.deepEqual(J(tpl.followUpTextProblems(t.body)), []);
  for (const m of Object.values(tpl.FOLLOW_UP_TEXT)) assert.deepEqual(J(tpl.followUpTextProblems(m)), []);
  assert.ok(tpl.followUpTextProblems("¡Últimas piezas, solo hoy!").length > 0);
  assert.ok(tpl.followUpTextProblems("Entrega inmediata garantizada").length > 0);
});

const att = load("src/lib/crm/attention-model.ts");
test("Tras explicar el medallón, una pregunta de precio no repite el párrafo y conserva $245", () => {
  const base = { enabled: true, eligibleConversation: true, today: "2026-11-03" };
  const first = att.planAttention({ ...base, state: att.initialAttentionState(), text: "¿Cuánto cuesta?" });
  assert.match(first.replyDraft, /Tiene un valor de \$245/);
  const again = att.planAttention({ ...base, state: { ...first.state, city: "Quito" }, text: "¿Y cuál es el precio?" });
  assert.equal(again.replyDraft, "El relieve tiene un valor de $245.");
  const delivery = att.planAttention({ ...base, state: { ...first.state, city: "Quito" }, text: "¿Cuándo es la entrega?" });
  assert.equal(delivery.replyDraft, "El relieve está listo en 10 días a partir de la confirmación de tu pedido.");
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const transpiled = (path) =>
  ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

const attention = { exports: {} };
vm.runInNewContext(transpiled("src/lib/crm/attention-model.ts"), {
  module: attention,
  exports: attention.exports,
});
const { planAttention, INTRO, INTRO_QUESTION, PREVIOUS_INTRO_QUESTIONS, PAYMENT_QUESTION } = attention.exports;

const storeModule = { exports: {} };
vm.runInNewContext(transpiled("src/lib/crm/whatsapp-store.server.ts"), {
  module: storeModule,
  exports: storeModule.exports,
  require: (s) => (s.includes("whatsapp-send") ? { dispatchWhatsAppReply: async () => {} } : {}),
  fetch,
  URLSearchParams,
  AbortSignal,
});
const { createWhatsAppStore } = storeModule.exports;

const owner = "10000000-0000-4000-8000-000000000001";
const conversation = "30000000-0000-4000-8000-000000000003";
const introBody = `${INTRO} ${INTRO_QUESTION}`;
const paymentBody = `Mide 60 cm de diámetro. ${PAYMENT_QUESTION}`;

/** Falsa base que solo devuelve las respuestas cuyo estado el código pidió. */
function storeWith(rows, capture) {
  return createWhatsAppStore(
    {
      SUPABASE_URL: "https://example.test",
      SUPABASE_SERVICE_ROLE_KEY: "synthetic",
      WHATSAPP_OWNER_USER_ID: owner,
      WHATSAPP_PHONE_NUMBER_ID: "456",
    },
    async (url) => {
      capture.push(url);
      if (url.includes("crm_whatsapp_conversations?"))
        return Response.json([
          {
            id: conversation,
            version: 3,
            mode: "automatic",
            awaiting_piece: false,
            medallion_explained: true,
            latest_at: "2026-11-10T15:00:00.000Z",
            opportunity: { city: null },
          },
        ]);
      if (url.includes("crm_whatsapp_outbox?")) {
        const wanted = new URL(url).searchParams.get("status") ?? "";
        const allowed = wanted.replace(/^in\.\(/, "").replace(/\)$/, "").split(",");
        return Response.json(rows.filter((row) => allowed.includes(row.status)));
      }
      throw new Error("unexpected query " + url);
    },
  );
}
const offered = (lastReply) => ({
  infoOffered: !!lastReply && [INTRO_QUESTION, ...PREVIOUS_INTRO_QUESTIONS].some((q) => lastReply.includes(q)),
  paymentOffered: !!lastReply && lastReply.includes(PAYMENT_QUESTION),
});

test("Lo que se ofreció se deduce del último mensaje realmente enviado", async () => {
  const urls = [];
  const snap = await storeWith([{ body: introBody, status: "accepted" }], urls).snapshot(
    "593991234567",
  );
  assert.equal(snap.lastReply, introBody);
  const outbox = new URL(urls.find((u) => u.includes("crm_whatsapp_outbox?")));
  assert.equal(outbox.searchParams.get("conversation_id"), "eq." + conversation);
  assert.equal(outbox.searchParams.get("owner_user_id"), "eq." + owner);
  assert.equal(outbox.searchParams.get("status"), "in.(accepted,sending,uncertain)");
  const plan = planAttention({
    state: { ...snap.state, ...offered(snap.lastReply) },
    text: "Sí",
    enabled: true,
    eligibleConversation: true,
  });
  assert.match(plan.replyDraft, /6 libras/);
  assert.match(plan.replyDraft, /¿Deseas que te envíe mis datos para la transferencia/);
  assert.equal(plan.state.paymentOffered, true);
});
test("Un borrador cancelado no cuenta como oferta: «Sí» no repite la información", async () => {
  const urls = [];
  const snap = await storeWith([{ body: introBody, status: "cancelled" }], urls).snapshot(
    "593991234567",
  );
  assert.equal(snap.lastReply, null);
  const plan = planAttention({
    state: { ...snap.state, ...offered(snap.lastReply) },
    text: "Sí",
    enabled: true,
    eligibleConversation: true,
  });
  assert.doesNotMatch(plan.replyDraft ?? "", /60 cm/);
  assert.equal(plan.state.mode, "human");
});
test("Tras la oferta de pago, «Sí» pasa a una persona y «No, gracias» guarda silencio", async () => {
  const urls = [];
  const snap = await storeWith([{ body: paymentBody, status: "accepted" }], urls).snapshot(
    "593991234567",
  );
  assert.equal(snap.lastReply, paymentBody);
  const yes = planAttention({
    state: { ...snap.state, ...offered(snap.lastReply) },
    text: "Sí",
    enabled: true,
    eligibleConversation: true,
  });
  assert.equal(yes.state.mode, "human");
  assert.match(yes.replyDraft, /coordinar la transferencia y la factura/);
  assert.equal(yes.handoff.reason, "Datos de transferencia y factura solicitados");
  const no = planAttention({
    state: { ...snap.state, ...offered(snap.lastReply) },
    text: "No, gracias",
    enabled: true,
    eligibleConversation: true,
  });
  assert.equal(no.replyDraft, null);
  assert.equal(no.state.mode, "automatic");
});
test("Si la base no responde por la última respuesta, el asistente no inventa una oferta", async () => {
  const store = createWhatsAppStore(
    {
      SUPABASE_URL: "https://example.test",
      SUPABASE_SERVICE_ROLE_KEY: "synthetic",
      WHATSAPP_OWNER_USER_ID: owner,
      WHATSAPP_PHONE_NUMBER_ID: "456",
    },
    async (url) => {
      if (url.includes("crm_whatsapp_conversations?"))
        return Response.json([
          {
            id: conversation,
            version: 3,
            mode: "automatic",
            awaiting_piece: false,
            medallion_explained: true,
            latest_at: "2026-11-10T15:00:00.000Z",
            opportunity: { city: null },
          },
        ]);
      throw new Error("database unavailable");
    },
  );
  const snap = await store.snapshot("593991234567");
  assert.equal(snap.lastReply, null);
  const plan = planAttention({
    state: { ...snap.state, ...offered(snap.lastReply) },
    text: "Sí",
    enabled: true,
    eligibleConversation: true,
  });
  assert.doesNotMatch(plan.replyDraft ?? "", /60 cm/);
});

test("Quien recibió la pregunta anterior «cómo adquirirlo» y responde «Sí» recibe la información de compra", () => {
  const plan = planAttention({
    state: { mode: "automatic", awaitingPiece: false, medallionExplained: true, ...offered("Hola... ¿Te gustaría que te dé más información sobre cómo adquirirlo?") },
    text: "Sí",
    enabled: true,
    eligibleConversation: true,
  });
  assert.match(plan.replyDraft, /anticipo del 40 %: \$98\./);
});

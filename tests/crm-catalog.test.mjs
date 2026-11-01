import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync("src/lib/crm/" + name + ".ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      require: (s) => load(s.replace("./", "")),
      Date,
      Number,
      JSON,
      Set,
      Uint8Array,
      AbortSignal,
      fetch,
      Blob,
      FormData,
      TextDecoder,
    },
  );
  cache.set(name, module.exports);
  return module.exports;
}
const { readApprovedCatalog, encodeCatalogReply, decodeCatalogReply } = load("catalog-model");
const { planAttention, initialAttentionState, ATTENTION_POLICY_VERSION } = load("attention-model");
const { dispatchWhatsAppReply } = load("whatsapp-send.server");
const { uploadApprovedWhatsAppMedia } = load("whatsapp-media-upload.server");
const now = Date.parse("2026-11-01T18:00:00Z");
const approved = {
  version: 1,
  revision: "cenas-1",
  category: "ultima_cena",
  ownerUserId: "10000000-0000-4000-8000-000000000001",
  phoneNumberId: "456",
  approvedAt: "2026-11-01T17:00:00Z",
  expiresAt: "2026-11-08T17:00:00Z",
  items: [
    { key: "cena-1", title: "Relieve de referencia", type: "image", mediaId: "123" },
    { key: "cena-2", title: "Otro acabado", type: "video", mediaId: "124" },
  ],
};
const env = {
  WHATSAPP_SEND_ENABLED: "true",
  WHATSAPP_APPROVED_POLICY: ATTENTION_POLICY_VERSION,
  WHATSAPP_AUTOMATION_APPROVED_AFTER: "2026-11-01T17:00:00Z",
  WHATSAPP_ACCESS_TOKEN: "synthetic",
  WHATSAPP_PHONE_NUMBER_ID: "456",
  WHATSAPP_OWNER_USER_ID: approved.ownerUserId,
  WHATSAPP_GRAPH_VERSION: "v99.0",
  WHATSAPP_CATALOG_ENABLED: "true",
  WHATSAPP_LAST_SUPPER_CATALOG: JSON.stringify(approved),
};
const plan = (text, catalog = null, state = initialAttentionState()) =>
  planAttention({ text, catalog, state, enabled: true, eligibleConversation: true });
test("Solo se ofrecen archivos aprobados de la misma cuenta; otras obras y rechazos se conservan para la propietaria", () => {
  assert.ok(readApprovedCatalog(env, now));
  for (const patch of [
    { WHATSAPP_CATALOG_ENABLED: "false" },
    { WHATSAPP_OWNER_USER_ID: "otra-cuenta" },
    { WHATSAPP_PHONE_NUMBER_ID: "999" },
    { WHATSAPP_LAST_SUPPER_CATALOG: JSON.stringify({ ...approved, expiresAt: "2026-10-31" }) },
    {
      WHATSAPP_LAST_SUPPER_CATALOG: JSON.stringify({
        ...approved,
        items: [{ ...approved.items[0], mediaId: "https://untrusted.test/image" }],
      }),
    },
    {
      WHATSAPP_LAST_SUPPER_CATALOG: JSON.stringify({
        ...approved,
        items: [approved.items[0], approved.items[0]],
      }),
    },
  ])
    assert.equal(readApprovedCatalog({ ...env, ...patch }, now), null);
  const ready = plan("¿Tienen un cuadro de la Última Cena?", approved);
  assert.equal(ready.state.mode, "human");
  assert.equal(ready.handoff.requestedPiece, "Última Cena");
  assert.equal(decodeCatalogReply(ready.replyDraft).items.length, 2);
  assert.equal(decodeCatalogReply(plan("Tienen la última cena").replyDraft), null);
  assert.equal(
    decodeCatalogReply(plan("Quiero comprar la Última Cena", approved).replyDraft),
    null,
  );
  assert.equal(
    decodeCatalogReply(plan("Quiero una virgen y la Última Cena", approved).replyDraft),
    null,
  );
  assert.match(plan("Ninguna de estas").handoff.reason, /Ninguna/);
  assert.equal(plan("Ninguna de estas", approved, ready.state).state.mode, "human");
  assert.equal(plan("Ninguna de estas", approved, ready.state).replyDraft, null);
});
function sender({
  allow = () => true,
  respond = () => Response.json({ messages: [{ id: "wamid.test" }] }),
  body = encodeCatalogReply(approved),
  environment = env,
} = {}) {
  let available = true;
  const calls = [],
    finishes = [],
    claims = [];
  const deps = {
    env: environment,
    now: () => now,
    store: {
      async claim(...args) {
        claims.push(args);
        if (!available) return null;
        available = false;
        return {
          id: "reply",
          recipient: "593991234567",
          phone_number_id: "456",
          kind: "handoff",
          body,
        };
      },
      canContinue: async () => allow(calls.length),
      finish: async (...args) => {
        finishes.push(args);
      },
    },
    http: async (url, init) => {
      calls.push([url, JSON.parse(init.body)]);
      return respond(calls.length);
    },
  };
  return { calls, finishes, claims, send: () => dispatchWhatsAppReply(deps, "reply") };
}
test("Fotos y videos respetan la revisión inicial, no se reenvían y se detienen ante otra respuesta o aceptación incierta", async () => {
  const h = sender();
  await h.send();
  await h.send();
  assert.equal(h.calls.length, 2);
  assert.equal(h.claims[0][3], true);
  assert.equal(h.calls[0][1].type, "image");
  assert.equal(h.calls[1][1].type, "video");
  assert.equal(h.calls[0][1].image.id, "123");
  assert.match(h.calls[1][1].video.caption, /Cuál/);
  assert.equal(h.finishes[0][1], "accepted");
  for (const options of [
    { allow: (count) => count < 1 },
    {
      respond: (count) =>
        count === 1
          ? Response.json({ messages: [{ id: "first" }] })
          : new Response("{}", { status: 400 }),
    },
    {
      respond: () => {
        throw new Error("timeout");
      },
    },
  ]) {
    const x = sender(options);
    await x.send();
    const sent = x.calls.length;
    await x.send();
    assert.equal(x.calls.length, sent);
    assert.equal(x.finishes[0][1], "uncertain");
  }
  for (const options of [
    { environment: { ...env, WHATSAPP_CATALOG_ENABLED: "false" } },
    {
      environment: {
        ...env,
        WHATSAPP_LAST_SUPPER_CATALOG: JSON.stringify({ ...approved, revision: "changed" }),
      },
    },
    { body: "[VALVERDE_MEDIA_V1]invalid" },
    { allow: () => false },
  ]) {
    const x = sender(options);
    await x.send();
    assert.equal(x.calls.length, 0);
  }
});
test("Cargar un archivo aprobado en Meta no envía mensajes ni permite formatos falsos o archivos sin aprobación", async () => {
  const jpeg = new Blob([new Uint8Array([255, 216, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0])], {
    type: "image/jpeg",
  });
  const calls = [];
  const upload = (input) =>
    uploadApprovedWhatsAppMedia(input, env, async (url, init) => {
      calls.push([url, init]);
      return Response.json({ id: "123" });
    });
  await assert.rejects(upload({ file: jpeg, name: "cena.jpg", approved: false }));
  await assert.rejects(
    upload({
      file: new Blob(["not a jpeg file"], { type: "image/jpeg" }),
      name: "cena.jpg",
      approved: true,
    }),
  );
  assert.equal(calls.length, 0);
  const result = await upload({ file: jpeg, name: "cena.jpg", approved: true });
  assert.equal(result.mediaId, "123");
  assert.equal(result.type, "image");
  assert.match(calls[0][0], /\/456\/media$/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].body.get("messaging_product"), "whatsapp");
  assert.equal(calls[0][1].redirect, "error");
});

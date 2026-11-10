import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const cache = new Map();
const providerDiagnostics = [];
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
      AbortSignal,
      fetch,
      console: { warn: (...values) => providerDiagnostics.push(values) },
    },
  );
  cache.set(name, module.exports);
  return module.exports;
}
const { dispatchWhatsAppReply } = load("whatsapp-send.server");
const { ATTENTION_POLICY_VERSION, INTRO, INTRO_QUESTION } = load("attention-model");
const now = Date.parse("2026-11-01T18:00:00Z");
const env = {
  WHATSAPP_SEND_ENABLED: "true",
  WHATSAPP_APPROVED_POLICY: ATTENTION_POLICY_VERSION,
  WHATSAPP_AUTOMATION_APPROVED_AFTER: "2026-11-01T17:00:00Z",
  WHATSAPP_ACCESS_TOKEN: "synthetic-token",
  WHATSAPP_GRAPH_VERSION: "v99.0",
  WHATSAPP_PHONE_NUMBER_ID: "456",
};
function setup(
  patch = {},
  response = () => new Response(JSON.stringify({ messages: [{ id: "wamid.synthetic.reply" }] })),
) {
  const calls = [],
    finished = [],
    claims = [];
  let available = true;
  const store = {
    async claim(...args) {
      claims.push(args);
      if (!available) return null;
      available = false;
      return {
        id: "reply-1",
        phone_number_id: "456",
        recipient: "593991234567",
        body: "Respuesta ficticia",
        kind: "answer",
        ...patch,
      };
    },
    async finish(...args) {
      finished.push(args);
    },
  };
  const deps = {
    env,
    store,
    now: () => now,
    http: async (...args) => {
      calls.push(args);
      return response();
    },
  };
  return { deps, calls, finished, claims, send: () => dispatchWhatsAppReply(deps, "reply-1") };
}
test("El envío permanece apagado sin política vigente, fecha de activación o configuración", async () => {
  for (const patch of [
    { WHATSAPP_SEND_ENABLED: "false" },
    { WHATSAPP_APPROVED_POLICY: "old" },
    { WHATSAPP_AUTOMATION_APPROVED_AFTER: "2027-01-01" },
    { WHATSAPP_ACCESS_TOKEN: "" },
    { WHATSAPP_GRAPH_VERSION: "invalid" },
  ]) {
    const h = setup();
    h.deps.env = { ...env, ...patch };
    await h.send();
    assert.equal(h.claims.length, 0);
    assert.equal(h.calls.length, 0);
  }
});
test("Una respuesta reclamada se envía una sola vez, con aprobación inicial y sin redirecciones", async () => {
  const h = setup();
  await h.send();
  await h.send();
  assert.equal(h.calls.length, 1);
  assert.equal(h.claims[0][3], true);
  const [url, options] = h.calls[0];
  assert.equal(url, "https://graph.facebook.com/v99.0/456/messages");
  assert.equal(options.redirect, "manual");
  assert.equal(options.headers.Authorization, "Bearer synthetic-token");
  assert.equal(JSON.parse(options.body).to, "593991234567");
  assert.deepEqual(h.finished, [["reply-1", "accepted", "wamid.synthetic.reply"]]);
});
test("Un timeout, error del proveedor o aceptación ambigua no provoca reenvío automático", async () => {
  for (const response of [
    () => {
      throw new Error("timeout");
    },
    () => new Response("{}", { status: 503 }),
    () => new Response("{}"),
  ]) {
    const h = setup({}, response);
    await h.send();
    await h.send();
    assert.equal(h.calls.length, 1);
    assert.equal(h.finished[0][1], "uncertain");
  }
  for (const status of [307, 403]) {
    const denied = setup({}, () => new Response("{}", { status }));
    await denied.send();
    await denied.send();
    assert.equal(denied.calls.length, 1);
    assert.equal(denied.finished[0][1], "failed");
  }
});
test("Otro número, destinatario inválido o promesa vencida no llega a la API", async () => {
  for (const patch of [
    { phone_number_id: "999" },
    { recipient: "not-a-number" },
    { id: "another-reply" },
    { body: "" },
  ]) {
    const h = setup(patch);
    await h.send();
    assert.equal(h.calls.length, 0);
    assert.equal(h.finished[0][1], "failed");
  }
  const expired = setup();
  expired.deps.now = () => Date.parse("2026-11-16T05:00:00Z");
  await expired.send();
  assert.equal(expired.calls.length, 0);
});
test("Una confirmación de almacenamiento perdida después del envío no duplica la respuesta", async () => {
  const h = setup();
  h.deps.store.finish = async () => {
    throw new Error("lost result");
  };
  await h.send();
  await h.send();
  assert.equal(h.calls.length, 1);
});
test("Los rechazos solo registran códigos numéricos sin mensajes ni claves del proveedor", async () => {
  const h = setup({}, () =>
    Response.json(
      {
        error: {
          code: 131005,
          error_subcode: 0,
          message: "private-provider-message",
          token: "private-token",
        },
      },
      { status: 403 },
    ),
  );
  await h.send();
  assert.equal(h.calls.length, 1);
  assert.equal(h.finished[0][1], "failed");
  const diagnostic = providerDiagnostics.at(-1);
  assert.equal(diagnostic[0], "valverde_whatsapp_send_rejected");
  assert.equal(diagnostic[1].status, 403);
  assert.equal(diagnostic[1].code, 131005);
  assert.doesNotMatch(
    JSON.stringify(diagnostic),
    /private-provider-message|private-token|recipient|Authorization/,
  );
});

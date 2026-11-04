import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const cache = new Map();
const diagnostics = [];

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
      console: { warn: (...values) => diagnostics.push(values) },
    },
  );
  cache.set(name, module.exports);
  return module.exports;
}

const { dispatchFollowUpSend, sendPendingFollowUps } = load("follow-up-send.server");

const env = {
  WHATSAPP_SEND_ENABLED: "true",
  WHATSAPP_ACCESS_TOKEN: "synthetic-token",
  WHATSAPP_GRAPH_VERSION: "v99.0",
  WHATSAPP_PHONE_NUMBER_ID: "456",
};

function setup(
  patch = {},
  response = () => new Response(JSON.stringify({ messages: [{ id: "wamid.synthetic.followup" }] })),
) {
  const calls = [],
    finished = [],
    claims = [];
  let available = true;
  const store = {
    async pending() {
      return ["item-1"];
    },
    async claim(...args) {
      claims.push(args);
      if (!available) return null;
      available = false;
      return {
        id: "item-1",
        template_name: "valverde_seguimiento_a1_aa617348",
        recipient: "593991234567",
        image_path: "owner/medallon.jpg",
        attempt: 1,
        follow_up_type: "A",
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
    http: async (...args) => {
      calls.push(args);
      return response();
    },
  };
  return { deps, calls, finished, claims, send: () => dispatchFollowUpSend(deps, "item-1") };
}

test("Sin envío habilitado, token, versión o número, no se reclama ni se llama a Meta", async () => {
  for (const patch of [
    { WHATSAPP_SEND_ENABLED: "false" },
    { WHATSAPP_SEND_ENABLED: "" },
    { WHATSAPP_ACCESS_TOKEN: "" },
    { WHATSAPP_GRAPH_VERSION: "invalid" },
    { WHATSAPP_PHONE_NUMBER_ID: "" },
  ]) {
    const h = setup();
    h.deps.env = { ...env, ...patch };
    await h.send();
    assert.equal(h.claims.length, 0);
    assert.equal(h.calls.length, 0);
  }
});

test("Una plantilla aprobada se envía una sola vez, como plantilla y sin redirecciones", async () => {
  const h = setup();
  await h.send();
  await h.send();
  assert.equal(h.calls.length, 1);
  const [url, options] = h.calls[0];
  assert.equal(url, "https://graph.facebook.com/v99.0/456/messages");
  assert.equal(options.redirect, "manual");
  assert.equal(options.headers.Authorization, "Bearer synthetic-token");
  const body = JSON.parse(options.body);
  assert.equal(body.to, "593991234567");
  assert.equal(body.type, "template");
  assert.equal(body.template.name, "valverde_seguimiento_a1_aa617348");
  assert.equal(body.template.language.code, "es");
  assert.equal(body.text, undefined);
  assert.deepEqual(h.finished, [["item-1", "sent", "wamid.synthetic.followup", ""]]);
});

test("Un timeout, un error del proveedor o una aceptación ilegible queda sin confirmar y no se reenvía", async () => {
  for (const response of [
    () => {
      throw new Error("timeout");
    },
    () => new Response("{}", { status: 503 }),
    () => new Response("{}"),
    () => new Response(JSON.stringify({ messages: [] })),
  ]) {
    const h = setup({}, response);
    await h.send();
    await h.send();
    assert.equal(h.calls.length, 1);
    assert.equal(h.finished[0][1], "uncertain");
  }
});

test("Un rechazo de Meta se registra como error, con el código y sin datos privados", async () => {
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
  assert.match(h.finished[0][3], /código 131005/);
  assert.doesNotMatch(
    JSON.stringify(h.finished),
    /private-provider-message|private-token|Authorization/,
  );
});

test("Otro identificador, destinatario inválido, nombre suelto o intento fuera de rango no llegan a la API", async () => {
  for (const patch of [
    { id: "another-item" },
    { recipient: "not-a-number" },
    { recipient: "" },
    { template_name: "" },
    { template_name: "valverde_seguimiento_a1_../../etc" },
    { attempt: 3 },
    { attempt: 0 },
  ]) {
    const h = setup(patch);
    await h.send();
    assert.equal(h.calls.length, 0);
    assert.equal(h.finished[0][1], "failed");
  }
});

test("Si otro tomó el seguimiento primero, no se envía", async () => {
  const h = setup();
  h.deps.store.claim = async () => null;
  await h.send();
  assert.equal(h.calls.length, 0);
  assert.equal(h.finished.length, 0);
});

test("Una confirmación de cierre perdida no provoca un segundo envío", async () => {
  const h = setup();
  h.deps.store.finish = async () => {
    throw new Error("lost result");
  };
  await h.send();
  await h.send();
  assert.equal(h.calls.length, 1);
});

test("La revisión solo repasa los seguimientos que la base dejó listos", async () => {
  const h = setup();
  assert.equal(await sendPendingFollowUps(h.deps), 1);
  assert.equal(h.calls.length, 1);

  const empty = setup();
  empty.deps.store.pending = async () => [];
  assert.equal(await sendPendingFollowUps(empty.deps), 0);
  assert.equal(empty.calls.length, 0);

  const broken = setup();
  broken.deps.store.pending = async () => {
    throw new Error("sin función");
  };
  assert.equal(await sendPendingFollowUps(broken.deps), 0);
  assert.equal(broken.calls.length, 0);
});

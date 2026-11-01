import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import ts from "typescript";
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const module = { exports: {} };
  const source = readFileSync("src/lib/crm/" + name + ".ts", "utf8");
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      require: (n) => load(n.replace("./", "")),
      crypto: webcrypto,
      TextEncoder,
      TextDecoder,
      Uint8Array,
      URL,
      URLSearchParams,
      Request,
      Response,
      AbortSignal,
      Date,
      Set,
      Number,
      JSON,
      Error,
    },
  );
  cache.set(name, module.exports);
  return module.exports;
}
const { createWhatsAppWebhook } = load("whatsapp-webhook.server");
const now = Date.now();
const epoch = String(Math.floor(now / 1000));
const env = {
  WHATSAPP_RECEIVE_ENABLED: "true",
  WHATSAPP_APP_SECRET: "synthetic-test-secret",
  WHATSAPP_VERIFY_TOKEN: "synthetic-verification",
  WHATSAPP_BUSINESS_ID: "123",
  WHATSAPP_PHONE_NUMBER_ID: "456",
  WHATSAPP_OWNER_USER_ID: "10000000-0000-4000-8000-000000000001",
  WHATSAPP_PUBLIC_ORIGIN: "https://example.test",
  WHATSAPP_APPROVED_AD_IDS: "789",
};
const envelope = (patch = {}, business = "123", phone = "456") => ({
  object: "whatsapp_business_account",
  entry: [
    {
      id: business,
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: { phone_number_id: phone },
            contacts: [{ wa_id: "593991234567", profile: { name: "Contacto ficticio" } }],
            messages: [
              {
                id: "wamid.synthetic.1",
                from: "593991234567",
                timestamp: epoch,
                type: "text",
                text: { body: "¿Cuánto cuesta el medallón?" },
                referral: { source_type: "ad", source_id: "789" },
                ...patch,
              },
            ],
          },
        },
      ],
    },
  ],
});
const path = "https://example.test/api/crm/whatsapp/webhook";
async function request(payload, secret = env.WHATSAPP_APP_SECRET) {
  const body = JSON.stringify(payload),
    key = await webcrypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
  const hash = Buffer.from(
    await webcrypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)),
  ).toString("hex");
  return new Request(path, {
    method: "POST",
    headers: { "x-hub-signature-256": "sha256=" + hash },
    body,
  });
}
function setup(config = env) {
  const events = [],
    plans = [];
  let snapshot = null;
  const store = {
    async snapshot() {
      return snapshot;
    },
    async save(e, s, p) {
      events.push(e);
      plans.push(p);
      return { duplicate: false };
    },
  };
  return {
    events,
    plans,
    store,
    setSnapshot: (s) => (snapshot = s),
    handler: createWhatsAppWebhook({ env: config, store, now: () => now }),
  };
}
test("El receptor verifica el challenge y permanece apagado sin autorización de recepción", async () => {
  const h = setup();
  assert.equal(
    (
      await h.handler(
        new Request(
          path + "?hub.mode=subscribe&hub.verify_token=synthetic-verification&hub.challenge=12345",
        ),
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await h.handler(
        new Request(path + "?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345"),
      )
    ).status,
    403,
  );
  assert.equal(
    (await setup({ ...env, WHATSAPP_RECEIVE_ENABLED: "false" }).handler(await request(envelope())))
      .status,
    503,
  );
});
test("Una firma inválida, otra cuenta o un número ajeno nunca escriben el CRM", async () => {
  const h = setup();
  assert.equal((await h.handler(await request(envelope(), "wrong"))).status, 401);
  await h.handler(await request(envelope({}, "other")));
  await h.handler(await request(envelope({}, "123", "999")));
  assert.equal(h.events.length, 0);
});
test("Se conserva origen, identidad y mensaje antes de reconocer la recepción", async () => {
  const h = setup();
  const r = await h.handler(await request(envelope()));
  assert.equal(r.status, 200);
  assert.equal(h.events[0].adId, "789");
  assert.equal(h.events[0].name, "Contacto ficticio");
  assert.match(h.plans[0].replyDraft, /\$285/);
});
test("Una conversación ajena al anuncio aprobado no dispara respuestas ni captura automática", async () => {
  const h = setup();
  await h.handler(await request(envelope({ referral: { source_type: "ad", source_id: "999" } })));
  assert.equal(h.events.length, 0);
});
test("Los siguientes mensajes conservan la sesión aunque no repitan la referencia del anuncio", async () => {
  const h = setup();
  h.setSnapshot({
    version: 2,
    state: { mode: "automatic", awaitingPiece: false, medallionExplained: true },
    latestAt: new Date(now - 10000).toISOString(),
  });
  await h.handler(
    await request(envelope({ referral: undefined, text: { body: "Quiero un retrato" } })),
  );
  assert.equal(h.plans[0].state.mode, "human");
  assert.equal(h.plans[0].handoff.requestedPiece, "retrato");
});
test("Una respuesta perdida del almacenamiento no se reconoce como recepción confirmada", async () => {
  const h = setup();
  h.store.save = async () => {
    throw new Error("synthetic storage failure");
  };
  assert.equal((await h.handler(await request(envelope()))).status, 503);
});
test("Un mensaje atrasado se conserva sin volver a automatizar una conversación tomada por una persona", async () => {
  const h = setup();
  h.setSnapshot({
    version: 3,
    state: { mode: "human", awaitingPiece: false, medallionExplained: true },
    latestAt: new Date(now + 1000).toISOString(),
  });
  await h.handler(await request(envelope()));
  assert.equal(h.plans[0].replyDraft, null);
  assert.equal(h.plans[0].state.mode, "human");
});
test("Archivos y audios se pasan a atención personal sin descargarlos ni enviarlos a IA", async () => {
  const h = setup();
  await h.handler(
    await request(
      envelope({ type: "audio", audio: { id: "media-not-downloaded" }, text: undefined }),
    ),
  );
  assert.equal(h.events[0].kind, "audio");
  assert.equal(h.plans[0].state.mode, "human");
  assert.equal(h.plans[0].replyDraft, null);
});

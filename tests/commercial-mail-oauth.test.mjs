import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
function fixture(overrides = {}, configuration = {}) {
  const module = { exports: {} };
  let now = 1000,
    exchanges = 0,
    revocations = 0;
  const env = {
    ZOHO_LOCAL_TEST_ENABLED: "true",
    ZOHO_REDIRECT_URI:
      "http://localhost:3000/api/commercial-mail/zoho/callback",
    ...configuration,
  };
  const origin = env.ZOHO_PUBLIC_ORIGIN || "http://localhost:3000";
  const runtimeModule = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(
      readFileSync("src/lib/commercial/mail/runtime.server.ts", "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
    {
      module: runtimeModule,
      exports: runtimeModule.exports,
      process: { env },
      crypto: webcrypto,
      URL,
      fetch,
      AbortSignal,
    },
  );
  vm.runInNewContext(
    ts.transpileModule(
      readFileSync("src/lib/commercial/mail/oauth-flow.server.ts", "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
    {
      module,
      exports: module.exports,
      require: (name) =>
        name === "./runtime.server" ? runtimeModule.exports : {},
      process: { env },
      crypto: webcrypto,
      URL,
      Response,
    },
  );
  const handle = module.exports.createOAuthHandler({
    authenticate: async (req) =>
      req.headers.get("authorization") === "Bearer test"
        ? "owner1"
        : req.headers.get("authorization") === "Bearer other"
          ? "owner2"
          : null,
    authorize: (state) =>
      `https://accounts.zoho.com/oauth/v2/auth?state=${state}`,
    exchange: async () => {
      exchanges++;
      return { accessToken: "private-access", refreshToken: "private-refresh" };
    },
    account: async () => "123",
    encrypt: async () => ({ iv: [1], ciphertext: [2] }),
    decrypt: async () => "private-refresh",
    revoke: async () => {
      revocations++;
    },
    now: () => now,
    ...overrides,
  });
  const req = (path, options = {}) =>
    new Request(`${origin}/api/commercial-mail/zoho/${path}`, {
      method: "POST",
      headers: { origin, authorization: "Bearer test" },
      ...options,
    });
  async function start() {
    const response = await handle(req("start"));
    assert.equal(response.status, 200);
    const result = await response.json();
    return {
      state: new URL(result.authorization).searchParams.get("state"),
      cookie: response.headers.get("set-cookie").split(";")[0],
    };
  }
  const callback = (state, cookie) =>
    req(`callback?state=${state}&code=test-code`, {
      method: "GET",
      headers: { cookie },
    });
  return {
    handle,
    req,
    start,
    callback,
    env,
    advance: () => {
      now += 601000;
    },
    count: () => exchanges,
    revocations: () => revocations,
  };
}
test("callback ligado al navegador, de un uso, sin exponer tokens", async () => {
  const f = fixture();
  const { state, cookie } = await f.start();
  assert.equal((await f.handle(f.callback(state, "wrong=1"))).status, 400);
  assert.equal(f.count(), 0);
  const response = await f.handle(f.callback(state, cookie));
  assert.equal(response.status, 303);
  assert.equal(
    response.headers.get("location"),
    "/gestion-comercial?zoho=connected",
  );
  assert.equal((await f.handle(f.callback(state, cookie))).status, 400);
  assert.equal(f.count(), 1);
  const status = await (await f.handle(f.req("status"))).json();
  assert.equal(status.connected, true);
  assert.ok(!JSON.stringify(status).includes("private"));
  const other = await (
    await f.handle(
      f.req("status", {
        headers: {
          origin: "http://localhost:3000",
          authorization: "Bearer other",
        },
      }),
    )
  ).json();
  assert.equal(other.connected, false);
  assert.equal((await f.handle(f.req("disconnect"))).status, 200);
  assert.equal(f.revocations(), 1);
  assert.equal(
    (await (await f.handle(f.req("status"))).json()).connected,
    false,
  );
});
test("el fallo del proveedor no filtra secretos, no conecta y consume el estado", async () => {
  for (const [step, expected] of [
    ["exchange", /intercambio de autorización/],
    ["account", /verificar el buzón principal/],
    ["encrypt", /configuración de cifrado/],
  ]) {
    const f = fixture({
      [step]: async () => {
        throw new Error("private-access private-refresh test-code");
      },
    });
    const { state, cookie } = await f.start();
    const response = await f.handle(f.callback(state, cookie));
    assert.equal(response.status, 502);
    const body = await response.text();
    assert.match(body, expected);
    assert.doesNotMatch(body, /private-access|private-refresh|test-code/);
    assert.equal(
      (await (await f.handle(f.req("status"))).json()).connected,
      false,
    );
    assert.equal((await f.handle(f.callback(state, cookie))).status, 400);
  }
});
test("rechaza estados vencidos, anónimos, origen externo y entorno publicado", async () => {
  const f = fixture();
  assert.equal(
    (
      await f.handle(
        f.req("start", { headers: { origin: "http://localhost:3000" } }),
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await f.handle(
        f.req("start", {
          headers: {
            origin: "https://evil.example",
            authorization: "Bearer test",
          },
        }),
      )
    ).status,
    403,
  );
  const { state, cookie } = await f.start();
  f.advance();
  assert.equal((await f.handle(f.callback(state, cookie))).status, 400);
  assert.equal(f.count(), 0);
  assert.equal(
    (
      await f.handle(
        new Request(
          "https://valverde-atelier-hub.lovable.app/api/commercial-mail/zoho/start",
          {
            method: "POST",
          },
        ),
      )
    ).status,
    503,
  );
  assert.equal((await f.handle(f.req("send"))).status, 404);
  f.env.ZOHO_LOCAL_TEST_ENABLED = "false";
  assert.equal((await f.handle(f.req("start"))).status, 503);
});
test("Campaigns tiene autorización separada y conserva la autenticación y origen del Manager", async () => {
  const connected = [],
    handled = [];
  const f = fixture({
    campaignAuthorization: (state) =>
      `https://accounts.zoho.com/oauth/v2/auth?state=${state}&scope=ZohoCampaigns.campaign.UPDATE`,
    campaigns: {
      connect: async (owner, tokens) => connected.push({ owner, tokens }),
      handle: async (owner, action, body) => {
        handled.push({ owner, action, body });
        return { connected: true };
      },
    },
  });
  const start = await f.handle(f.req("campaigns/start"));
  assert.equal(start.status, 200);
  const authorization = new URL((await start.json()).authorization);
  assert.equal(
    authorization.searchParams.get("scope"),
    "ZohoCampaigns.campaign.UPDATE",
  );
  const cookie = start.headers.get("set-cookie").split(";")[0];
  const callback = await f.handle(
    f.callback(authorization.searchParams.get("state"), cookie),
  );
  assert.equal(
    callback.headers.get("location"),
    "/gestion-comercial?campaigns=connected",
  );
  assert.equal(connected.length, 1);
  assert.equal(connected[0].owner, "owner1");
  assert.equal(
    (await (await f.handle(f.req("status"))).json()).connected,
    false,
  );
  assert.equal(
    (
      await f.handle(
        f.req("campaigns/send", {
          body: '{"approval":"test","authorized":true}',
        }),
      )
    ).status,
    200,
  );
  assert.equal(handled.length, 1);
  assert.equal(handled[0].action, "send");
  assert.equal(
    (
      await f.handle(
        f.req("campaigns/send", {
          headers: { origin: "http://localhost:3000" },
          body: "{}",
        }),
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await f.handle(
        f.req("campaigns/send", {
          headers: {
            origin: "https://evil.example",
            authorization: "Bearer test",
          },
          body: "{}",
        }),
      )
    ).status,
    403,
  );
  assert.equal(
    (await f.handle(f.req("campaigns/send", { body: "not json" }))).status,
    400,
  );
  assert.equal(handled.length, 1);
});

const productionConfig = {
  ZOHO_RUNTIME_MODE: "production",
  ZOHO_PUBLIC_ORIGIN: "https://valverde.example",
  ZOHO_REDIRECT_URI:
    "https://valverde.example/api/commercial-mail/zoho/callback",
  ZOHO_REGION: "us",
  ZOHO_CLIENT_ID: "fixture-client",
  ZOHO_CLIENT_SECRET: "fixture-secret",
  ZOHO_TOKEN_ENCRYPTION_KEY: "ab".repeat(32),
  SUPABASE_URL: "https://fixture.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
  SUPABASE_PUBLISHABLE_KEY: "fixture-public",
};
test("producción acepta solo el origen HTTPS y callback exactos, conserva cookie Secure y aislación", async () => {
  const f = fixture({}, productionConfig);
  const { state, cookie } = await f.start();
  assert.equal((await f.handle(f.callback(state, cookie))).status, 303);
  const status = await (await f.handle(f.req("status"))).json();
  assert.equal(status.localOnly, false);
  assert.equal(status.connected, true);
  const start = await f.handle(f.req("start"));
  assert.match(start.headers.get("set-cookie"), /; Secure/);
  for (const origin of [
    "https://evil.example",
    "https://valverde.example.evil.example",
    "http://valverde.example",
  ]) {
    const response = await f.handle(
      new Request(`${origin}/api/commercial-mail/zoho/start`, {
        method: "POST",
        headers: { origin, authorization: "Bearer test" },
      }),
    );
    assert.equal(response.status, 503);
  }
  f.env.ZOHO_REDIRECT_URI =
    "https://other.example/api/commercial-mail/zoho/callback";
  assert.equal((await f.handle(f.req("start"))).status, 503);
});
test("publicación sin secretos o sin almacenamiento muestra pendiente, nunca conectado", async () => {
  for (const name of [
    "ZOHO_CLIENT_SECRET",
    "ZOHO_TOKEN_ENCRYPTION_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ]) {
    const f = fixture({}, { ...productionConfig, [name]: "" });
    const response = await f.handle(f.req("status"));
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.equal(result.setupPending, true);
    assert.equal(result.connected, false);
    assert.equal(f.count(), 0);
  }
  const f = fixture(
    {
      store: {
        health: async () => {
          throw new Error("Almacenamiento privado no disponible.");
        },
      },
    },
    productionConfig,
  );
  assert.equal((await f.handle(f.req("start"))).status, 503);
  assert.equal(f.count(), 0);
});

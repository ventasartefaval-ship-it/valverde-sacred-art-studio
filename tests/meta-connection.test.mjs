import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync("src/lib/meta-ads/connection.server.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  {
    module,
    exports: module.exports,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    crypto: webcrypto,
    Response,
    Request,
    AbortSignal,
    fetch,
    process: { env: {} },
  },
);
const { metaConfig, metaCrypt, metaAuthorization, createMetaHandler } = module.exports;
const env = {
  META_PUBLIC_ORIGIN: "https://valverde.example",
  META_APP_ID: "123",
  META_APP_SECRET: "private-secret",
  META_OWNER_USER_ID: "owner",
  META_TOKEN_ENCRYPTION_KEY: "ab".repeat(32),
  SUPABASE_SERVICE_ROLE_KEY: "service",
  SUPABASE_URL: "https://db.example",
  SUPABASE_PUBLISHABLE_KEY: "public",
};
function request(action, headers = {}, body = "{}") {
  return new Request(env.META_PUBLIC_ORIGIN + "/api/meta-ads/" + action, {
    method: "POST",
    headers: { origin: env.META_PUBLIC_ORIGIN, Authorization: "Bearer valid", ...headers },
    body,
  });
}
function harness() {
  let calls = [],
    pending = null,
    connection = null;
  const fetcher = async (input, options = {}) => {
    const url = String(input);
    calls.push({ url, options });
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: "owner" });
    if (url.includes("/rest/v1/rpc/")) {
      const d = JSON.parse(options.body);
      switch (d.p_operation) {
        case "health":
          return Response.json(true);
        case "pending_put":
          pending = { ...d.p_payload, state: d.p_key };
          return Response.json(null);
        case "pending_take": {
          const p = pending;
          if (p?.state === d.p_key && p?.browser === d.p_payload.browser) {
            pending = null;
            return Response.json(p);
          }
          return Response.json(null);
        }
        case "connection_put":
          connection = d.p_payload;
          return Response.json(null);
        case "connection_get":
          return Response.json(connection);
        case "disconnect":
          connection = null;
          pending = null;
          return Response.json(null);
      }
    }
    if (url.includes("/oauth/access_token?"))
      return Response.json({ access_token: "private-token", expires_in: 3600 });
    if (url.includes("/debug_token?"))
      return Response.json({
        data: { is_valid: true, app_id: "123", scopes: ["ads_read"], expires_at: 1900000000 },
      });
    if (url.includes("/me/adaccounts?"))
      return Response.json({
        data: [
          { id: "act_45", name: "Real account", currency: "USD", account_status: 1 },
          { id: "act_46", name: "Second account", currency: "EUR", account_status: 1 },
        ],
      });
    if (url.includes("/act_46/insights?"))
      return Response.json({
        data: [
          {
            campaign_id: "222",
            campaign_name: "Second campaign",
            account_currency: "EUR",
            spend: "8",
          },
        ],
      });
    if (url.includes("/act_45/insights?"))
      return Response.json({
        data: [
          {
            campaign_id: "111",
            campaign_name: "Real campaign",
            account_currency: "USD",
            spend: "12.50",
            impressions: "100",
            actions: [{ action_type: "lead", value: "2" }],
          },
        ],
        paging: { next: "https://graph.facebook.com/private-token" },
      });
    if (url.includes("/act_45/campaigns?"))
      return Response.json({
        data: [
          {
            id: "111",
            name: "Existing campaign",
            effective_status: "ACTIVE",
            objective: "OUTCOME_LEADS",
            daily_budget: "900",
            targeting: { private: "Never forward" },
          },
        ],
      });
    throw Error("unexpected request " + url);
  };
  return {
    handler: createMetaHandler({
      env,
      fetcher,
      authenticate: async () => "owner",
      now: () => 1800000000000,
    }),
    calls,
    get pending() {
      return pending;
    },
    get connection() {
      return connection;
    },
  };
}
test("missing setup fails closed without external calls", async () => {
  let calls = 0;
  const h = createMetaHandler({
    env: {},
    fetcher: async () => {
      calls++;
      throw Error();
    },
  });
  const r = await h(request("start"));
  assert.equal(r.status, 503);
  assert.equal(calls, 0);
});
test("exact HTTPS origin required and authorization contains no app secret", () => {
  assert.throws(() =>
    metaConfig({ ...env, META_PUBLIC_ORIGIN: "http://valverde.example" }, request("start")),
  );
  assert.throws(() =>
    metaConfig({ ...env, META_PUBLIC_ORIGIN: "https://other.example" }, request("start")),
  );
  const url = metaAuthorization(metaConfig(env, request("start")), "a".repeat(64));
  assert.ok(url.includes("ads_read"));
  assert.ok(!url.includes("private-secret"));
});
test("origin and owner checks happen before private data is read", async () => {
  const h = harness();
  assert.equal(
    (await h.handler(request("status", { origin: "https://evil.example" }))).status,
    403,
  );
  assert.equal(h.calls.length, 0);
  const bad = createMetaHandler({
    env,
    authenticate: async () => "other",
    fetcher: async () => Response.json({ id: "other" }),
  });
  assert.equal((await bad(request("status"))).status, 403);
});
test("ciphertext is owner bound and cannot be decoded with another key", async () => {
  const encrypted = await metaCrypt("private-token", "owner", env.META_TOKEN_ENCRYPTION_KEY);
  assert.equal(await metaCrypt(encrypted, "owner", env.META_TOKEN_ENCRYPTION_KEY), "private-token");
  await assert.rejects(metaCrypt(encrypted, "other", env.META_TOKEN_ENCRYPTION_KEY));
  await assert.rejects(metaCrypt(encrypted, "owner", "cd".repeat(32)));
});
test("OAuth is durable, consumed once, encrypted and never exposes tokens", async () => {
  const h = harness();
  const start = await h.handler(request("start"));
  const json = await start.json();
  assert.ok(json.authorization);
  const p = h.pending;
  const callback = new Request(
    `${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=granted`,
    { headers: { cookie: "valverde_meta_state=" + p.browser } },
  );
  const done = await h.handler(callback);
  assert.equal(done.status, 303);
  assert.equal(h.connection.encrypted.ciphertext.includes("private-token"), false);
  assert.equal(JSON.stringify(h.connection).includes("private-token"), false);
  const text = await (await h.handler(request("status"))).text();
  assert.ok(!text.includes("private-token"));
  assert.ok(!text.includes("private-secret"));
  assert.equal((await h.handler(callback)).status, 400);
});
test("no exchange on mismatched cookie; accounts must be explicitly selected", async () => {
  const h = harness();
  await h.handler(request("start"));
  const p = h.pending;
  assert.equal(
    (
      await h.handler(
        new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
          headers: { cookie: "valverde_meta_state=wrong" },
        }),
      )
    ).status,
    400,
  );
  assert.equal(
    h.calls.some((c) => c.url.includes("/oauth/access_token")),
    false,
  );
  await h.handler(
    new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
      headers: { cookie: "valverde_meta_state=" + p.browser },
    }),
  );
  assert.equal((await h.handler(request("campaigns"))).status, 409);
  assert.equal(
    (await h.handler(request("select", {}, JSON.stringify({ accountId: "act_999" })))).status,
    403,
  );
  assert.equal(
    (await h.handler(request("select", {}, JSON.stringify({ accountId: "act_45" })))).status,
    200,
  );
  const result = await (await h.handler(request("campaigns"))).json();
  assert.equal(result.campaigns[0].name, "Existing campaign");
  assert.equal(result.canExecute, false);
  assert.equal(
    h.calls
      .filter((c) => c.url.startsWith("https://graph.facebook.com/"))
      .some((c) => c.options.method === "POST" || c.options.method === "DELETE"),
    false,
  );
});
test(
  "private runtime ACL and atomic consumption",
  { skip: !process.env.PGLITE_MODULE },
  async () => {
    const { PGlite } = await import(process.env.PGLITE_MODULE);
    const db = new PGlite();
    await db.exec(
      "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;",
    );
    await db.exec(readFileSync("drizzle/migrations/0029_meta_connection.sql", "utf8"));
    const acl = await db.query(
      "SELECT has_function_privilege('authenticated','public.meta_private_runtime_rpc(text,uuid,text,jsonb)','EXECUTE') AS permitted,has_table_privilege('authenticated','public.meta_private_runtime','SELECT') AS readable",
    );
    assert.equal(acl.rows[0].permitted, false);
    assert.equal(acl.rows[0].readable, false);
    const owner = "11111111-1111-4111-8111-111111111111";
    await db.exec(
      `INSERT INTO auth.users VALUES('${owner}');SET request.jwt.claim.role='service_role';`,
    );
    await db.query("SELECT public.meta_private_runtime_rpc($1,$2,$3,$4)", [
      "pending_put",
      owner,
      "state",
      { owner, browser: "cookie", expires: Date.now() + 600000 },
    ]);
    const take = () =>
      db.query("SELECT public.meta_private_runtime_rpc($1,$2,$3,$4) AS value", [
        "pending_take",
        null,
        "state",
        { browser: "cookie" },
      ]);
    assert.equal((await take()).rows[0].value.owner, owner);
    assert.equal((await take()).rows[0].value, null);
    await db.close();
  },
);
test("storage failures expose only a safe stage and HTTP status", async () => {
  const h = createMetaHandler({
    env,
    authenticate: async () => "owner",
    fetcher: async (input) =>
      String(input).endsWith("/auth/v1/user")
        ? Response.json({ id: "owner" })
        : new Response("private upstream details", { status: 401 }),
  });
  const response = await h(request("status"));
  const result = await response.json();
  assert.equal(response.status, 502);
  assert.equal(result.diagnostic, "private_storage_401");
  assert.equal(JSON.stringify(result).includes("private-secret"), false);
  assert.equal(JSON.stringify(result).includes("private upstream details"), false);
});

test("callback navigation renders only safe diagnostics, never OAuth credentials or upstream text", async () => {
  const req = new Request(
    env.META_PUBLIC_ORIGIN + "/api/meta-ads/callback?code=private-code&state=private-state",
  );
  const response = await module.exports.metaCallbackNavigation(
    req,
    Response.json(
      { diagnostic: "meta_code_exchange", error: "private-token private-secret" },
      { status: 502 },
    ),
  );
  assert.match(response.headers.get("Content-Type"), /text\/html/);
  const html = await response.text();
  assert.match(html, /meta_code_exchange/);
  assert.match(html, /href="\/agente-meta-ads"/);
  for (const value of ["private-code", "private-state", "private-token", "private-secret"])
    assert.ok(!html.includes(value));
  const malicious = await module.exports.metaCallbackNavigation(
    req,
    Response.json({ diagnostic: "<script>bad</script>" }, { status: 502 }),
  );
  assert.ok(!(await malicious.text()).includes("<script>"));
  const success = new Response(null, {
    status: 303,
    headers: { Location: env.META_PUBLIC_ORIGIN + "/agente-meta-ads" },
  });
  assert.equal(await module.exports.metaCallbackNavigation(req, success), success);
});

test("exchange errors expose numeric codes only and distinguish missing lifetime", async () => {
  for (const [exchange, expected] of [
    [
      Response.json(
        { error: { code: 1, message: "Error validating client secret: private-secret" } },
        { status: 400 },
      ),
      "meta_app_secret",
    ],
    [
      Response.json(
        { error: { code: 190, error_subcode: 123, message: "private provider text" } },
        { status: 400 },
      ),
      "meta_code_exchange_190_123",
    ],
    [Response.json({ access_token: "private-token" }), "meta_token_lifetime"],
  ]) {
    const h = harness();
    await h.handler(request("start"));
    const p = h.pending;
    const handler = createMetaHandler({
      env,
      authenticate: async () => "owner",
      fetcher: async (input) =>
        String(input).includes("/oauth/access_token?") ? exchange : Response.json(p),
    });
    const res = await handler(
      new Request(
        `${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=private-code`,
        { headers: { cookie: "valverde_meta_state=" + p.browser } },
      ),
    );
    const result = await res.json();
    assert.equal(result.diagnostic, expected);
    assert.ok(!JSON.stringify(result).includes("private"));
  }
});

test("provider requests use explicit string URLs and never follow redirects", async () => {
  const h = harness();
  await h.handler(request("start"));
  const p = h.pending;
  await h.handler(
    new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
      headers: { cookie: "valverde_meta_state=" + p.browser },
    }),
  );
  for (const call of h.calls.filter((c) => c.url.startsWith("https://graph.facebook.com/")))
    assert.equal(call.options.redirect, "manual");
  const failing = createMetaHandler({
    env,
    authenticate: async () => "owner",
    fetcher: async (input) => {
      if (String(input).includes("/oauth/access_token?")) {
        assert.equal(typeof input, "string");
        throw new TypeError("network private-secret");
      }
      return Response.json(p);
    },
  });
  const result = await (
    await failing(
      new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
        headers: { cookie: "valverde_meta_state=" + p.browser },
      }),
    )
  ).json();
  assert.equal(result.diagnostic, "meta_exchange_transport_network");
  assert.ok(!JSON.stringify(result).includes("private-secret"));
});

test("one or two accounts are checked against the live grant before selection", async () => {
  const h = harness();
  await h.handler(request("start"));
  const p = h.pending;
  await h.handler(
    new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
      headers: { cookie: "valverde_meta_state=" + p.browser },
    }),
  );
  for (const accountIds of [[], ["act_45", "act_45"], ["act_45", "act_99", "act_100"]])
    assert.equal(
      (await h.handler(request("select", {}, JSON.stringify({ accountIds })))).status,
      400,
    );
  assert.equal(
    (await h.handler(request("select", {}, JSON.stringify({ accountIds: ["act_45", "act_99"] }))))
      .status,
    403,
  );
  assert.equal(
    (await h.handler(request("select", {}, JSON.stringify({ accountIds: ["act_45"] })))).status,
    200,
  );
  const status = await (await h.handler(request("status"))).json();
  assert.deepEqual(status.selectedAccounts, ["act_45"]);
});
test("insights retain missing values, period, currency and partial status without leaking tokens", async () => {
  const h = harness();
  await h.handler(request("start"));
  const p = h.pending;
  await h.handler(
    new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
      headers: { cookie: "valverde_meta_state=" + p.browser },
    }),
  );
  assert.equal((await h.handler(request("insights"))).status, 409);
  await h.handler(request("select", {}, JSON.stringify({ accountId: "act_45" })));
  assert.equal(
    (await h.handler(request("insights", {}, JSON.stringify({ period: "maximum" })))).status,
    400,
  );
  const result = await (
    await h.handler(request("insights", {}, JSON.stringify({ period: "last_30d" })))
  ).json();
  assert.equal(result.period, "last_30d");
  assert.equal(result.accounts[0].campaigns[0].spend, 12.5);
  assert.equal(result.accounts[0].campaigns[0].clicks, null);
  assert.equal(result.accounts[0].hasMore, true);
  assert.ok(!JSON.stringify(result).includes("private-token"));
  assert.equal(
    h.calls
      .filter((c) => c.url.startsWith("https://graph.facebook.com/"))
      .some((c) => c.options.method === "POST"),
    false,
  );
  const row = module.exports.normalizeMetaInsight({
    spend: "",
    clicks: "no",
    cpc: -1,
    actions: [{ action_type: "lead", value: "0" }],
  });
  assert.equal(row.spend, null);
  assert.equal(row.clicks, null);
  assert.equal(row.cpc, null);
  assert.equal(row.actions[0].value, 0);
});

test("two selected accounts keep their results and currencies separate", async () => {
  const h = harness();
  await h.handler(request("start"));
  const p = h.pending;
  await h.handler(
    new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
      headers: { cookie: "valverde_meta_state=" + p.browser },
    }),
  );
  const selected = await h.handler(
    request("select", {}, JSON.stringify({ accountIds: ["act_45", "act_46"] })),
  );
  assert.equal(selected.status, 200);
  const result = await (await h.handler(request("insights"))).json();
  assert.equal(result.accounts.length, 2);
  assert.equal(result.accounts[0].campaigns[0].currency, "USD");
  assert.equal(result.accounts[1].campaigns[0].currency, "EUR");
  assert.equal(result.accounts[1].campaigns[0].spend, 8);
});

test("audit joins read-only configuration with metrics and labels partial failures", async () => {
  const h = harness();
  await h.handler(request("start"));
  const p = h.pending;
  await h.handler(
    new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
      headers: { cookie: "valverde_meta_state=" + p.browser },
    }),
  );
  await h.handler(request("select", {}, JSON.stringify({ accountId: "act_45" })));
  const response = await h.handler(request("audit"));
  assert.equal(response.status, 200);
  const data = await response.json();
  const config = data.accounts[0].configuration;
  assert.equal(config.campaigns.available, true);
  assert.equal(config.campaigns.rows[0].daily_budget, "900");
  assert.equal(config.campaigns.rows[0].targeting, undefined);
  assert.equal(config.adsets.available, false);
  assert.equal(config.ads.available, false);
  assert.match(config.budgetUnits, /unidades menores/);
  assert.equal(data.canExecute, false);
  for (const c of h.calls.filter((c) => c.url.startsWith("https://graph.facebook.com/")))
    assert.equal(c.options.method || "GET", "GET");
  const row = module.exports.normalizeMetaConfiguration({
    id: "123",
    daily_budget: "",
    lifetime_budget: "nan",
    attribution_spec: [{ event_type: "CLICK_THROUGH", window_days: 7, token: "private" }],
    creative: {
      title: "Cuadro",
      body: "Descripción",
      video_id: "456",
      object_story_spec: { private: "no" },
    },
    phone: "secret",
  });
  assert.equal(row.daily_budget, null);
  assert.equal(row.lifetime_budget, null);
  assert.equal(row.phone, undefined);
  assert.equal(row.attribution_spec[0].token, undefined);
  assert.equal(row.creative.object_story_spec, undefined);
});

test("named campaign focus is declared and does not include unrelated configuration", async () => {
  const h = harness();
  await h.handler(request("start"));
  const p = h.pending;
  await h.handler(
    new Request(`${env.META_PUBLIC_ORIGIN}/api/meta-ads/callback?state=${p.state}&code=x`, {
      headers: { cookie: "valverde_meta_state=" + p.browser },
    }),
  );
  await h.handler(request("select", {}, JSON.stringify({ accountId: "act_45" })));
  const result = await (
    await h.handler(
      request("audit", {}, JSON.stringify({ period: "last_7d", focus: "Analiza Real campaign" })),
    )
  ).json();
  assert.equal(result.accounts[0].focused, true);
  assert.equal(result.accounts[0].configuration.campaigns.rows.length, 1);
  assert.equal(result.accounts[0].configuration.campaigns.rows[0].id, "111");
});

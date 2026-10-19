import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
function load(path, dependencies = {}, extras = {}) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      URL,
      AbortSignal,
      fetch,
      TextEncoder,
      Response,
      Request,
      require: (name) => dependencies[name] ?? require(name),
      ...extras,
    },
  );
  return module.exports;
}
const runtime = load("src/lib/meta-ads/runtime.ts");
const env = {
  META_ADS_AI_ENABLED: "true",
  META_ADS_OWNER_USER_ID: "owner",
  OPENAI_API_KEY: "sk-test-private-do-not-print",
  META_ADS_MODEL: "gpt-6.1-sol",
  META_ADS_MONTHLY_LIMIT_USD: "5",
};
const base = {
  env,
  userId: "owner",
  messages: [{ role: "user", content: "Revisa mi campaña privada" }],
  instructions: "advisor",
  reserveBudget: async () => true,
};
const secret = "sk-private-provider-body-and-campaign-data";
for (const [status, providerCode, expected] of [
  [401, "invalid_api_key", "authentication"],
  [403, "permission_denied", "permission"],
  [404, "model_not_found", "model_unavailable"],
  [429, "insufficient_quota", "quota"],
  [429, "rate_limit_exceeded", "rate_limit"],
  [400, "unsupported_parameter", "request_rejected"],
  [502, "server_error", "provider_unavailable"],
  [302, "redirect", "request_rejected"],
])
  test(`HTTP ${status}/${providerCode} is identified without relaying the provider body or retrying`, async () => {
    let calls = 0,
      settled = 0;
    await assert.rejects(
      runtime.runMetaAdvisor({
        ...base,
        settleBudget: async () => {
          settled++;
          return true;
        },
        fetcher: async () => {
          calls++;
          return Response.json({ error: { code: providerCode, message: secret } }, { status });
        },
      }),
      (error) => {
        assert.equal(error.code, expected);
        assert.equal(error.diagnostic.httpStatus, status);
        const publicResult = runtime.metaAgentFailure(error, "safe-reference");
        assert.equal(publicResult.error.code, expected);
        assert.equal(publicResult.available, false);
        assert.doesNotMatch(JSON.stringify(publicResult), /sk-|campaña privada|provider-body/);
        return true;
      },
    );
    assert.equal(calls, 1);
    assert.equal(settled, 0); // Ambiguous failures must never release the reservation.
  });
test("transport and body timeouts are distinguished from connection/JSON errors", async () => {
  for (const [stage, timedOut, expected] of [
    ["fetch", true, "timeout"],
    ["fetch", false, "connection"],
    ["body", true, "timeout"],
    ["body", false, "invalid_response"],
  ]) {
    const failure = Object.assign(new Error(secret), {
      name: timedOut ? "TimeoutError" : "TypeError",
    });
    await assert.rejects(
      runtime.runMetaAdvisor({
        ...base,
        fetcher: async () => {
          if (stage === "fetch") throw failure;
          return {
            ok: true,
            json: async () => {
              throw failure;
            },
          };
        },
      }),
      (error) => {
        assert.equal(error.code, expected);
        assert.doesNotMatch(JSON.stringify(runtime.metaAgentFailure(error, "ref")), /sk-/);
        return true;
      },
    );
  }
});
test("incomplete generation is classified and its verified usage is still settled once", async () => {
  let settled = [],
    calls = 0;
  await assert.rejects(
    runtime.runMetaAdvisor({
      ...base,
      settleBudget: async (used) => {
        settled.push(used);
        return true;
      },
      fetcher: async () => {
        calls++;
        return Response.json({
          model: env.META_ADS_MODEL,
          service_tier: "default",
          usage: { input_tokens: 100, output_tokens: 1600 },
          status: "incomplete",
          incomplete_details: { reason: "max_output_tokens" },
          output: [{ content: [{ type: "output_text", text: "Partial recommendation" }] }],
        });
      },
    }),
    (error) => error.code === "output_limit",
  );
  assert.deepEqual(settled, [16500]);
  assert.equal(calls, 1);
});
test("invalid, empty and unfinished results are not presented as advice", async () => {
  for (const [body, code] of [
    [null, "invalid_response"],
    [[], "invalid_response"],
    [{ status: "in_progress" }, "incomplete_response"],
    [
      { status: "incomplete", incomplete_details: { reason: "content_filter" } },
      "incomplete_response",
    ],
    [{ status: "failed", error: { message: secret } }, "provider_unavailable"],
    [{ status: "completed", output: [] }, "empty_response"],
  ])
    await assert.rejects(
      runtime.runMetaAdvisor({
        ...base,
        fetcher: async () => Response.json(body),
      }),
      (error) => error.code === code,
    );
});
test("budget failures never call the provider and unknown exceptions never expose their text", async () => {
  for (const [reserveBudget, expected] of [
    [undefined, "budget_unavailable"],
    [
      async () => {
        throw new Error(secret);
      },
      "budget_unavailable",
    ],
    [async () => false, "budget_exceeded"],
  ])
    await assert.rejects(
      runtime.runMetaAdvisor({
        ...base,
        reserveBudget,
        fetcher: async () => {
          assert.fail("provider must not be called");
        },
      }),
      (error) => error.code === expected,
    );
  const result = runtime.metaAgentFailure(new Error(secret), "ref");
  assert.equal(result.error.code, "unknown_failure");
  assert.doesNotMatch(JSON.stringify(result), /sk-|stack|provider-body/);
});
test("server returns serializable safe failure and logs only fixed diagnostic fields", async () => {
  const logs = [];
  const chain = {
    middleware() {
      return this;
    },
    validator() {
      return this;
    },
    handler(fn) {
      return fn;
    },
  };
  const server = load(
    "src/lib/meta-ads/agent.server.ts",
    {
      "@tanstack/react-start": { createServerFn: () => chain },
      "@tanstack/react-start/server": { getRequest: () => new Request("https://valverde.test") },
      "@/integrations/supabase/auth-middleware": { requireSupabaseAuth: {} },
      "./runtime": {
        ...runtime,
        runMetaAdvisor: async () => {
          throw new runtime.MetaAgentError("timeout", { stage: "provider", elapsedMs: 30001 });
        },
      },
      "./instructions": { META_AGENT_INSTRUCTIONS: "private instructions" },
      "./knowledge.server": { loadOfficialKnowledge: async () => ({ documents: [] }) },
      "./budget.server": {
        reserveMetaAgentRequest: async () => true,
        settleMetaAgentRequest: async () => true,
      },
      "./connection.server": {
        createMetaHandler: () => async () => Response.json({ accounts: [] }),
      },
    },
    {
      process: { env },
      crypto: { randomUUID: () => "support-reference" },
      console: { warn: (value) => logs.push(JSON.parse(value)) },
    },
  );
  const result = await server.askMetaAgent({
    context: { userId: "owner" },
    data: { ...base, includeMeta: true },
  });
  assert.equal(result.error.code, "timeout");
  assert.equal(result.error.reference, "support-reference");
  assert.deepEqual(logs, [
    {
      event: "meta_agent_failure",
      reference: "support-reference",
      code: "timeout",
      stage: "provider",
      elapsedMs: 30001,
    },
  ]);
  assert.doesNotMatch(JSON.stringify({ result, logs }), /sk-|campaña privada|private instructions/);
});

test("fixed diagnostic probe is owner-only, reserves before generation and cannot send campaign data", async () => {
  const reservations = [],
    payloads = [],
    settlements = [];
  const chain = {
    middleware() {
      return this;
    },
    validator() {
      return this;
    },
    handler(fn) {
      return fn;
    },
  };
  const server = load(
    "src/lib/meta-ads/agent.server.ts",
    {
      "@tanstack/react-start": { createServerFn: () => chain },
      "@tanstack/react-start/server": {},
      "@/integrations/supabase/auth-middleware": { requireSupabaseAuth: {} },
      "./runtime": {
        ...runtime,
        runMetaAdvisor: async (args) => {
          assert.equal(args.campaignContext, undefined);
          assert.equal(args.officialKnowledge, undefined);
          return runtime.runMetaAdvisor({
            ...args,
            fetcher: async (_, options) => {
              assert.equal(reservations.length, 1);
              payloads.push(JSON.parse(options.body));
              return Response.json({
                model: env.META_ADS_MODEL,
                service_tier: "default",
                status: "completed",
                usage: { input_tokens: 500, output_tokens: 20 },
                output: [
                  { content: [{ type: "output_text", text: "Prueba de respuesta completada." }] },
                ],
              });
            },
          });
        },
      },
      "./instructions": { META_AGENT_INSTRUCTIONS: "private instructions" },
      "./knowledge.server": {
        loadOfficialKnowledge: () => {
          assert.fail("no source fetch for probe");
        },
      },
      "./connection.server": {
        createMetaHandler: () => {
          assert.fail("no Meta read for probe");
        },
      },
      "./budget.server": {
        reserveMetaAgentRequest: async (_, owner, reference, amount) => {
          reservations.push({ owner, reference, amount });
          return true;
        },
        settleMetaAgentRequest: async (_, owner, reference, amount) => {
          settlements.push({ owner, reference, amount });
          return true;
        },
      },
    },
    { process: { env }, crypto: { randomUUID: () => "support-ref" }, console: { warn() {} } },
  );
  const unauthorized = await server.checkMetaAgentResponse({
    context: { userId: "other" },
    data: { message: secret },
  });
  assert.equal(unauthorized.available, false);
  assert.equal(reservations.length, 0);
  const result = await server.checkMetaAgentResponse({
    context: { userId: "owner" },
    data: { message: secret },
  });
  assert.equal(result.available, true);
  assert.ok(reservations[0].amount > 0 && reservations[0].amount < 85580);
  assert.equal(payloads[0].max_output_tokens, 1600);
  assert.equal(payloads[0].store, false);
  assert.equal(payloads[0].tools, undefined);
  assert.doesNotMatch(JSON.stringify(payloads), /sk-|private instructions|campaña privada/);
  assert.equal(settlements[0].amount, 2700);
});

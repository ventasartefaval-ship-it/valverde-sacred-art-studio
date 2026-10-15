import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
test(
  "budget reservation is server-only, atomic and never exceeds five dollars",
  { skip: !process.env.PGLITE_MODULE },
  async () => {
    const { PGlite } = await import(process.env.PGLITE_MODULE);
    const db = new PGlite();
    await db.exec(
      "CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;",
    );
    await db.exec(readFileSync("drizzle/migrations/0030_meta_agent_budget.sql", "utf8"));
    const acl = await db.query(
      "SELECT has_function_privilege('authenticated','public.meta_agent_reserve_budget(uuid,bigint,bigint)','EXECUTE') AS execute,has_table_privilege('authenticated','public.meta_agent_monthly_usage','SELECT') AS readable",
    );
    assert.equal(acl.rows[0].execute, false);
    assert.equal(acl.rows[0].readable, false);
    const owner = "11111111-1111-4111-8111-111111111111";
    await db.exec(
      `INSERT INTO auth.users VALUES('${owner}');SET request.jwt.claim.role='service_role';`,
    );
    const reserve = (amount, limit = 5000000) =>
      db.query("SELECT public.meta_agent_reserve_budget($1,$2,$3) AS accepted", [
        owner,
        amount,
        limit,
      ]);
    assert.equal((await reserve(4900000)).rows[0].accepted, true);
    assert.equal((await reserve(100001)).rows[0].accepted, false);
    const simultaneous = await Promise.all([reserve(100000), reserve(100000)]);
    assert.equal(simultaneous.filter((r) => r.rows[0].accepted).length, 1);
    const total = await db.query(
      "SELECT reserved_microusd,requests FROM public.meta_agent_monthly_usage",
    );
    assert.equal(Number(total.rows[0].reserved_microusd), 5000000);
    assert.equal(total.rows[0].requests, 2);
    await assert.rejects(reserve(1, 6000000));
    await db.exec("SET request.jwt.claim.role='authenticated'");
    await assert.rejects(reserve(1));
    await db.close();
  },
);
test("reservation client validates settings and sends no fake Bearer for opaque service key", async () => {
  const module = { exports: {} };
  let calls = [];
  vm.runInNewContext(
    ts.transpileModule(readFileSync("src/lib/meta-ads/budget.server.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      AbortSignal,
      fetch: async (url, options) => {
        calls.push({ url, options });
        return Response.json(true);
      },
    },
  );
  const reserve = module.exports.reserveMetaAgentBudget;
  await assert.rejects(reserve({}, "owner", 12));
  assert.equal(calls.length, 0);
  await reserve(
    {
      SUPABASE_URL: "https://db.example/",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_private",
      META_ADS_MONTHLY_LIMIT_USD: "5",
    },
    "owner",
    1000,
  );
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.redirect, "manual");
  assert.equal(JSON.parse(calls[0].options.body).p_limit_microusd, 5000000);
});

test(
  "settlement releases only its own unused reservation once and retains previous history",
  { skip: !process.env.PGLITE_MODULE },
  async () => {
    const { PGlite } = await import(process.env.PGLITE_MODULE);
    const db = new PGlite();
    await db.exec(
      "CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;",
    );
    for (const file of ["0030_meta_agent_budget.sql", "0031_meta_budget_settlement.sql"])
      await db.exec(readFileSync("drizzle/migrations/" + file, "utf8"));
    const owner = "11111111-1111-4111-8111-111111111111",
      req = "22222222-2222-4222-8222-222222222222";
    await db.exec(
      `INSERT INTO auth.users VALUES('${owner}');SET request.jwt.claim.role='service_role';`,
    );
    await db.query("SELECT public.meta_agent_reserve_budget($1,4780000,5000000)", [owner]);
    const reserve = () =>
      db.query("SELECT public.meta_agent_reserve_request($1,$2,200000,5000000) AS ok", [
        owner,
        req,
      ]);
    assert.equal((await reserve()).rows[0].ok, true);
    assert.equal((await reserve()).rows[0].ok, false);
    await assert.rejects(
      db.query("SELECT public.meta_agent_settle_request($1,$2,200001)", [owner, req]),
    );
    const settle = () =>
      db.query("SELECT public.meta_agent_settle_request($1,$2,1000) AS ok", [owner, req]);
    const settled = await Promise.all([settle(), settle()]);
    assert.equal(settled.filter((r) => r.rows[0].ok).length, 1);
    assert.equal(
      Number(
        (await db.query("SELECT reserved_microusd FROM public.meta_agent_monthly_usage")).rows[0]
          .reserved_microusd,
      ),
      4781000,
    );
    await db.exec("SET request.jwt.claim.role='authenticated'");
    await assert.rejects(settle());
    await db.close();
  },
);

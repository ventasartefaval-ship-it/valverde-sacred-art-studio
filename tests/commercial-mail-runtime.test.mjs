import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import ts from "typescript";

function runtime() {
  const module = { exports: {} };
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
      module,
      exports: module.exports,
      process: { env: {} },
      fetch,
      URL,
      AbortSignal,
      crypto: webcrypto,
    },
  );
  return module.exports;
}
const env = {
  SUPABASE_URL: "https://fixture.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_fixture",
  ZOHO_REGION: "us",
};
test("almacén privado usa destino fijo, clave solo en cabecera y nunca hace reintentos", async () => {
  const calls = [];
  const store = runtime().createSupabaseRuntime(
    async (url, options) => {
      calls.push({ url: String(url), options });
      return Response.json(true);
    },
    () => env,
  );
  await store.health();
  assert.equal(
    calls[0].url,
    "https://fixture.supabase.co/rest/v1/rpc/commercial_mail_runtime",
  );
  assert.equal(calls[0].options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.redirect, "error");
  assert.doesNotMatch(calls[0].options.body, /sb_secret/);
  let attempts = 0;
  const down = runtime().createSupabaseRuntime(
    async () => {
      attempts++;
      return new Response("private response", { status: 503 });
    },
    () => env,
  );
  await assert.rejects(
    down.journal.claim({ campaignKey: "campaign_key_123", owner: "owner" }),
    /no disponible/,
  );
  assert.equal(attempts, 1);
});

test(
  "PostgreSQL: tokens privados, consumo atómico, persistencia y bloqueo distribuido",
  {
    skip: !process.env.PGLITE_MODULE,
  },
  async () => {
    const { PGlite } = await import(process.env.PGLITE_MODULE);
    const db = new PGlite();
    try {
      await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('test.role',true) $$;
      GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;`);
      await db.exec(
        readFileSync("drizzle/migrations/0028_mail_agent_runtime.sql", "utf8"),
      );
      const owner = "10000000-0000-4000-8000-000000000001";
      const other = "10000000-0000-4000-8000-000000000002";
      await db.query("insert into auth.users values($1),($2)", [owner, other]);
      for (const role of ["anon", "authenticated"]) {
        await db.exec(`SET ROLE ${role}`);
        await assert.rejects(
          db.query("select * from public.commercial_mail_runtime_state"),
          /permission denied/,
        );
        await assert.rejects(
          db.query("select * from public.commercial_campaign_attempts"),
          /permission denied/,
        );
        await assert.rejects(
          db.query("select public.commercial_mail_runtime('health')"),
          /permission denied/,
        );
        await db.exec("RESET ROLE");
      }
      await db.query("select set_config('test.role','service_role',false)");
      const rpc = async (_url, options) => {
        const body = JSON.parse(options.body);
        const result = await db.query(
          "select public.commercial_mail_runtime($1,$2,$3,$4) as result",
          [body.p_operation, body.p_owner, body.p_key, body.p_payload],
        );
        return Response.json(result.rows[0].result);
      };
      const first = runtime().createSupabaseRuntime(rpc, () => env);
      const second = runtime().createSupabaseRuntime(rpc, () => env);
      await first.health();
      const expires = Date.now() + 600_000;
      const encrypted = { iv: [1], ciphertext: [2] };
      await first.putConnection(owner, "campaigns", { encrypted, expires });
      assert.deepEqual(
        (await second.getConnection(owner, "campaigns", Date.now())).encrypted,
        encrypted,
      );
      assert.equal(
        await second.getConnection(other, "campaigns", Date.now()),
        null,
      );
      assert.equal(await second.getConnection(owner, "mail", Date.now()), null);
      await first.putPending("state", { owner, browser: "cookie", expires });
      assert.equal(
        await second.takePending("state", "wrong", Date.now()),
        null,
      );
      const pending = await Promise.all([
        first.takePending("state", "cookie", Date.now()),
        second.takePending("state", "cookie", Date.now()),
      ]);
      assert.equal(pending.filter(Boolean).length, 1);
      await first.putApproval("approval", {
        owner,
        snapshot: { key: "campaign_key_123" },
        expires,
      });
      assert.equal(
        await second.takeApproval("approval", other, Date.now()),
        null,
      );
      const approvals = await Promise.all([
        first.takeApproval("approval", owner, Date.now()),
        second.takeApproval("approval", owner, Date.now()),
      ]);
      assert.equal(approvals.filter(Boolean).length, 1);
      const attempt = {
        owner,
        campaignKey: "campaign_key_123",
        name: "Presentación",
        count: 90,
        startedAt: new Date().toISOString(),
        state: "sending",
      };
      const claims = await Promise.all([
        first.journal.claim(attempt),
        second.journal.claim({ ...attempt, owner: other }),
      ]);
      assert.equal(claims.filter(Boolean).length, 1);
      const persisted = await second.journal.get(attempt.campaignKey);
      await first.journal.finish({ ...persisted, state: "unknown" });
      const restarted = runtime().createSupabaseRuntime(rpc, () => env);
      assert.equal(
        (await restarted.journal.get(attempt.campaignKey)).state,
        "unknown",
      );
      assert.equal(await restarted.journal.claim(attempt), false);
      await first.deleteConnection(owner, "campaigns");
      assert.equal(
        await restarted.getConnection(owner, "campaigns", Date.now()),
        null,
      );
      assert.equal(await restarted.journal.claim(attempt), false); // Desconectar nunca borra el bloqueo.
    } finally {
      await db.close();
    }
  },
);

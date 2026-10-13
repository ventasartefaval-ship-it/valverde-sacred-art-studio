import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { createRequire } from "node:module";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
const nativeRequire = createRequire(import.meta.url);
function modules(
  fetcher = async () => {
    throw new Error("No real network in tests");
  },
) {
  const cache = new Map();
  function load(file) {
    file = resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    vm.runInNewContext(
      ts.transpileModule(readFileSync(file, "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      {
        module,
        exports: module.exports,
        require: (name) =>
          name.startsWith(".")
            ? load(resolve(dirname(file), `${name}.ts`))
            : nativeRequire(name),
        process: {
          cwd: () => process.cwd(),
          env: {
            ZOHO_REGION: "us",
            ZOHO_CLIENT_ID: "test-client",
            ZOHO_CLIENT_SECRET: "test-secret",
            ZOHO_REDIRECT_URI:
              "http://localhost:3000/api/commercial-mail/zoho/callback",
          },
        },
        crypto: webcrypto,
        fetch: fetcher,
        URL,
        URLSearchParams,
        AbortSignal,
        TextEncoder,
        TextDecoder,
      },
    );
    return module.exports;
  }
  return {
    adapter: load("src/lib/commercial/mail/campaigns.server.ts"),
    agent: load("src/lib/commercial/mail/campaign-agent.server.ts"),
    runtime: load("src/lib/commercial/mail/runtime.server.ts"),
  };
}
const snapshot = () => ({
  key: "campaign_key_123",
  name: "Presentación autorizada",
  status: "Reviewed",
  subject: "Arte sacro",
  from: "info@valverdesacrum.online",
  replyTo: "info@valverdesacrum.online",
  count: 90,
  preview: "https://campaigns.zoho.com/EmailDisplayAction.do?campaignId=123",
  lists: [{ key: "list_key_123", name: "Parroquias con permiso", count: 90 }],
});
async function fixture(options = {}) {
  const {
    agent: { createCampaignAgent },
    adapter: { CampaignRejection },
  } = modules();
  let current = snapshot(),
    calls = 0,
    now = 1000;
  const records = new Map();
  const deps = {
    list: async () => [current],
    details: async () => structuredClone(current),
    send: async () => {
      calls++;
      if (options.rejected)
        throw new CampaignRejection(
          "6611",
          "La campaña necesita la revisión de Zoho antes de enviarse.",
        );
      if (options.fail) throw new Error("private token response");
      return "inprogress";
    },
    encrypt: async () => ({ iv: [1], ciphertext: [2] }),
    decrypt: async () => "private-refresh",
    refresh: async () => "private-access",
    revoke: async () => undefined,
    now: () => now,
    store: options.store,
    journal: options.journal ??
      options.store?.journal ?? {
        get: async (key) => records.get(key) ?? null,
        claim: async (value) => {
          if (records.has(value.campaignKey)) return false;
          records.set(value.campaignKey, value);
          return true;
        },
        finish: async (value) => records.set(value.campaignKey, value),
      },
  };
  const agent = createCampaignAgent(deps);
  const connect = (owner = "owner1") =>
    agent.connect(owner, {
      accessToken: "private-access",
      refreshToken: "private-refresh",
    });
  await connect();
  return {
    agent,
    deps,
    connect,
    calls: () => calls,
    change: (value) => {
      current = { ...current, ...value };
    },
    advance: (ms) => {
      now += ms;
    },
    prepare: (owner = "owner1") =>
      agent.handle(owner, "prepare", { key: current.key }),
    send: (approval, owner = "owner1") =>
      agent.handle(owner, "send", { approval, authorized: true }),
  };
}
test("bloquea estados activos o finales, remitentes ajenos y destinatarios inválidos", async () => {
  for (const changed of [
    { status: "ToBeReviewed" },
    { status: "InProgress" },
    { status: "Scheduled" },
    { status: "Sent" },
    { from: "other@example.com" },
    { replyTo: "other@example.com" },
    { count: 0 },
    { count: 2001 },
    { lists: [] },
  ]) {
    const f = await fixture();
    f.change(changed);
    const result = await f.prepare();
    assert.equal(result.approval, "");
    assert.ok(result.blocked);
    assert.equal(f.calls(), 0);
  }
});
test("un borrador autorizado se somete al proveedor; su rechazo nunca figura como envío", async () => {
  const f = await fixture({ rejected: true });
  f.change({ status: "Draft" });
  const { approval, blocked } = await f.prepare();
  assert.ok(approval);
  assert.equal(blocked, "");
  const result = await f.send(approval);
  assert.equal(result.attempt.state, "rejected");
  assert.equal(result.attempt.providerStatus, "6611");
  assert.match(result.message, /no se inició/);
  assert.equal((await f.prepare()).approval, "");
  assert.equal(f.calls(), 1);
});
test("aprobación vinculada al propietario, de un uso y necesaria para enviar", async () => {
  const f = await fixture();
  await f.connect("owner2");
  const { approval } = await f.prepare();
  await assert.rejects(f.send(approval, "owner2"), /autorice/);
  await assert.rejects(
    f.agent.handle("owner1", "send", { approval }),
    /autorice/,
  );
  const results = await Promise.allSettled([
    f.send(approval),
    f.send(approval),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(f.calls(), 1);
  const ok = results.find((r) => r.status === "fulfilled").value;
  assert.equal(ok.attempt.state, "accepted");
  assert.equal(ok.attempt.providerStatus, "inprogress");
  assert.doesNotMatch(JSON.stringify(ok), /private-/);
  assert.equal((await f.prepare()).approval, "");
});
test("cambios posteriores en campaña invalidan el envío", async () => {
  for (const changed of [
    { count: 91 },
    { subject: "Otro mensaje" },
    { revision: "modified-after-approval" },
    { lists: [{ key: "list_other_123", name: "Otra lista", count: 90 }] },
  ]) {
    const f = await fixture();
    const { approval } = await f.prepare();
    f.change(changed);
    await assert.rejects(f.send(approval), /cambió/);
    assert.equal(f.calls(), 0);
  }
});
test("aprobación y conexión vencidas impiden enviar; desconectar invalida revisiones", async () => {
  const f = await fixture();
  const { approval } = await f.prepare();
  f.advance(601000);
  await assert.rejects(f.send(approval), /autorice/);
  const next = await f.prepare();
  await f.agent.handle("owner1", "disconnect");
  await assert.rejects(f.send(next.approval), /autorice/);
  assert.equal(f.calls(), 0);
  await f.connect();
  f.advance(3600001);
  assert.equal((await f.agent.handle("owner1", "status")).connected, false);
  await assert.rejects(f.prepare(), /Conecte/);
});
test("un resultado incierto se conserva y nunca dispara reintento automático", async () => {
  const f = await fixture({ fail: true });
  const { approval } = await f.prepare();
  const result = await f.send(approval);
  assert.equal(result.attempt.state, "unknown");
  assert.doesNotMatch(JSON.stringify(result), /private/);
  assert.equal((await f.prepare()).approval, "");
  assert.equal(f.calls(), 1);
});
test("el bloqueo de duplicados persiste tras reinicio y es atómico entre agentes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "valverde-campaign-test-"));
  try {
    const {
      agent: { fileJournal },
    } = modules();
    const f = await fixture({ journal: fileJournal(directory) });
    const second = await fixture({ journal: fileJournal(directory) });
    const firstApproval = await f.prepare(),
      secondApproval = await second.prepare();
    const results = await Promise.allSettled([
      f.send(firstApproval.approval),
      second.send(secondApproval.approval),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(f.calls() + second.calls(), 1);
    const restarted = await fixture({ journal: fileJournal(directory) });
    assert.equal((await restarted.prepare()).approval, "");
    assert.equal((await stat(directory)).mode & 0o777, 0o700);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
test("OAuth reutiliza callback, pide solo lectura y actualización de campañas", () => {
  const { adapter } = modules();
  const url = new URL(adapter.campaignAuthorizationUrl("x".repeat(64)));
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "http://localhost:3000/api/commercial-mail/zoho/callback",
  );
  assert.match(url.searchParams.get("scope"), /ZohoCampaigns.campaign.UPDATE/);
  assert.doesNotMatch(
    url.searchParams.get("scope"),
    /ALL|DELETE|ZohoMail.messages|contact/,
  );
});
test("API conserva secretos en servidor, usa destino fijo y no acepta éxito ambiguo", async () => {
  const calls = [];
  let data = { response: { code: "200", campaign_status: "inprogress" } };
  const { adapter } = modules(async (url, init) => {
    calls.push({ url, init });
    return { ok: true, json: async () => data };
  });
  assert.equal(
    await adapter.dispatchCampaign("private-access", "campaign_key_123"),
    "inprogress",
  );
  assert.equal(
    calls[0].url,
    "https://campaigns.zoho.com/api/v1.1/sendcampaign",
  );
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(
    calls[0].init.headers.Authorization,
    "Zoho-oauthtoken private-access",
  );
  assert.doesNotMatch(String(calls[0].init.body), /private-access/);
  data = { code: "200", campaign_status: "Draft" };
  await assert.rejects(
    adapter.dispatchCampaign("token", "campaign_key_123"),
    /no confirmó/,
  );
  data = { code: "6611", message: "private-provider-value" };
  await assert.rejects(
    adapter.dispatchCampaign("token", "campaign_key_123"),
    /revisión/,
  );
});
test("normaliza respuestas documentadas y descarta enlaces de vista previa externos", async () => {
  const { adapter } = modules(async (url) => ({
    ok: true,
    json: async () =>
      url.includes("recentcampaigns")
        ? {
            code: "0",
            recent_campaigns: [
              {
                campaign_key: "campaign_key_123",
                campaign_name: "Presentación",
                campaign_status: "Reviewed",
                campaign_preview: "https://evil.example/",
              },
            ],
          }
        : {
            code: "0",
            campaign_status: "Reviewed",
            total_contacts_count: 90,
            "campaign-details": [
              {
                campaign_name: "Presentación",
                email_subject: "Arte",
                email_from: "info@valverdesacrum.online",
                reply_to: "info@valverdesacrum.online",
              },
            ],
            associated_mailing_lists: [
              {
                listkey: "list_key_123",
                listname: "Parroquias",
                contactscount: "90",
              },
            ],
          },
  }));
  const details = await adapter.campaignDetails("token", "campaign_key_123");
  assert.equal(details.preview, "");
  assert.equal(details.count, 90);
  assert.equal(details.lists[0].count, 90);
  adapter.assertReady(details);
});

test("reconoce el conteo real de Campaigns 3.0 sin convertir datos vacíos en cero", async () => {
  let counts = { total_subscribers_count: 90 };
  const { adapter } = modules(async (url) => ({
    ok: true,
    json: async () =>
      url.includes("recentcampaigns")
        ? {
            code: "0",
            recent_campaigns: [
              {
                campaign_key: "campaign_key_123",
                campaign_name: "Presentación",
                campaign_status: "Draft",
              },
            ],
          }
        : {
            code: "0",
            campaign_status: "Draft",
            ...counts,
            "campaign-details": [
              {
                email_subject: "Arte",
                email_from: "info@valverdesacrum.online",
                reply_to: "info@valverdesacrum.online",
              },
            ],
            associated_mailing_lists: [
              {
                listkey: "list_key_123",
                listname: "Parroquias",
                contactscount: "90",
              },
            ],
          },
  }));
  for (const value of [90, "90"]) {
    counts = { total_subscribers_count: value };
    const details = await adapter.campaignDetails("token", "campaign_key_123");
    assert.equal(details.count, 90);
    adapter.assertReady(details);
  }
  for (const value of [
    null,
    undefined,
    "",
    " ",
    true,
    -1,
    1.5,
    "desconocido",
  ]) {
    counts = { total_subscribers_count: value };
    await assert.rejects(
      adapter.campaignDetails("token", "campaign_key_123"),
      /número de destinatarios/,
    );
  }
});

test("conexión y revisión sobreviven a otra instancia con almacén compartido y un intento por campaña", async () => {
  const store = modules().runtime.createMemoryRuntime();
  const first = await fixture({ store });
  const { approval } = await first.prepare();
  const second = await fixture({ store });
  assert.equal((await second.agent.handle("owner1", "status")).connected, true);
  const results = await Promise.allSettled([
    first.send(approval),
    second.send(approval),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(first.calls() + second.calls(), 1);
  const restarted = await fixture({ store });
  assert.equal((await restarted.prepare()).approval, "");
  assert.equal(
    (await restarted.agent.handle("owner2", "status")).connected,
    false,
  );
});
test("el registro local conserva el nombre previo del archivo para no perder bloqueos", async () => {
  const { createHash } = await import("node:crypto");
  const { writeFile, mkdir } = await import("node:fs/promises");
  const directory = await mkdtemp(join(tmpdir(), "valverde-legacy-journal-"));
  try {
    const record = {
      owner: "owner1",
      campaignKey: "campaign_key_123",
      name: "Anterior",
      count: 90,
      startedAt: "2026-10-12T12:00:00Z",
      state: "rejected",
      providerStatus: "6611",
    };
    await mkdir(directory, { recursive: true });
    const name = createHash("sha256").update(record.campaignKey).digest("hex");
    await writeFile(join(directory, `${name}.json`), JSON.stringify(record));
    const journal = modules().agent.fileJournal(directory);
    assert.deepEqual(
      JSON.parse(JSON.stringify(await journal.get(record.campaignKey))),
      record,
    );
    assert.equal(await journal.claim(record), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("la huella de revisión tolera el orden de claves JSONB y sigue detectando cambios", async () => {
  const { agent } = modules();
  const original = snapshot();
  const reordered = Object.fromEntries(Object.entries(original).reverse());
  reordered.lists = original.lists.map((item) =>
    Object.fromEntries(Object.entries(item).reverse()),
  );
  assert.equal(
    await agent.snapshotFingerprint(original),
    await agent.snapshotFingerprint(reordered),
  );
  reordered.subject = "Contenido distinto";
  assert.notEqual(
    await agent.snapshotFingerprint(original),
    await agent.snapshotFingerprint(reordered),
  );
});

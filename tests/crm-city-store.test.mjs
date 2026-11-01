import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync("src/lib/crm/whatsapp-store.server.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  {
    module,
    exports: module.exports,
    require: (s) => (s.includes("whatsapp-send") ? { dispatchWhatsAppReply: async () => {} } : {}),
    fetch,
    URLSearchParams,
    AbortSignal,
  },
);
const { createWhatsAppStore } = module.exports;
const owner = "10000000-0000-4000-8000-000000000001",
  opportunity = "20000000-0000-4000-8000-000000000002";
function setup(patchResult, fail = false) {
  const calls = [];
  const store = createWhatsAppStore(
    {
      SUPABASE_URL: "https://example.test",
      SUPABASE_SERVICE_ROLE_KEY: "synthetic",
      WHATSAPP_OWNER_USER_ID: owner,
      WHATSAPP_PHONE_NUMBER_ID: "456",
    },
    async (url, init) => {
      calls.push([url, init]);
      if (url.includes("/rpc/"))
        return Response.json({
          duplicate: false,
          conversation_id: "30000000-0000-4000-8000-000000000003",
        });
      if (url.includes("crm_whatsapp_conversations?"))
        return Response.json([{ opportunity_id: opportunity }]);
      if (fail) throw new Error("Uncertain write");
      return Response.json(patchResult);
    },
  );
  return {
    calls,
    save: () =>
      store.save(
        {
          customerId: "593991234567",
          providerId: "synthetic",
          name: "Ficticio",
          kind: "text",
          text: "Soy de Cuenca",
          occurredAt: new Date().toISOString(),
          adId: "789",
        },
        {
          version: 2,
          state: { mode: "automatic", awaitingPiece: false, medallionExplained: true },
          latestAt: new Date().toISOString(),
        },
        {
          state: {
            mode: "automatic",
            awaitingPiece: false,
            medallionExplained: true,
            city: "Cuenca",
          },
          replyDraft: "Gracias",
          handoff: null,
        },
      ),
  };
}
test("La ciudad usa el campo existente y solo actualiza la oportunidad del mismo propietario si sigue vacío", async () => {
  const h = setup([{ id: opportunity, city: "Cuenca" }]);
  await h.save();
  const [url, init] = h.calls.at(-1),
    q = new URL(url).searchParams;
  assert.equal(q.get("owner_user_id"), "eq." + owner);
  assert.equal(q.get("id"), "eq." + opportunity);
  assert.equal(q.get("city"), "eq.");
  assert.equal(init.method, "PATCH");
  assert.equal(init.headers.Prefer, "return=representation");
  assert.deepEqual(JSON.parse(init.body), { city: "Cuenca" });
});
test("Una edición manual de la ciudad se conserva sin reemplazarla", async () => {
  await setup([]).save();
});
test("Una escritura de ciudad incierta no se oculta como un guardado confirmado", async () => {
  await assert.rejects(setup(null, true).save(), /Uncertain/);
});

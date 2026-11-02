import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync("src/lib/crm/whatsapp-connection.server.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { module, exports: module.exports, AbortSignal, fetch },
);
const { inspectWhatsAppConnection, connectWhatsAppAccount } = module.exports;
const env = {
  WHATSAPP_APP_ID: "123",
  WHATSAPP_PHONE_NUMBER_ID: "456",
  WHATSAPP_BUSINESS_ID: "789",
  WHATSAPP_GRAPH_VERSION: "v26.0",
  WHATSAPP_ACCESS_TOKEN: "EAsyntheticPrivateTokenForOfflineTestsOnly1234567890",
  WHATSAPP_RECEIVE_ENABLED: "true",
  WHATSAPP_SEND_ENABLED: "false",
  WHATSAPP_INITIAL_REVIEW_ENABLED: "true",
};
const response = (body, status = 200) => new Response(JSON.stringify(body), { status });
function api({
  platform = "CLOUD_API",
  phone = "456",
  denied = false,
  linked = false,
  ambiguous = false,
} = {}) {
  const calls = [];
  let subscribed = linked;
  const http = async (url, options) => {
    calls.push({ url, options });
    assert.ok(!url.includes(env.WHATSAPP_ACCESS_TOKEN));
    assert.equal(options.headers.Authorization, "Bearer " + env.WHATSAPP_ACCESS_TOKEN);
    assert.equal(options.redirect, "manual");
    if (denied)
      return response({ error: { message: "Never expose " + env.WHATSAPP_ACCESS_TOKEN } }, 403);
    if (url.includes("/456?"))
      return response({ id: "456", platform_type: platform, is_on_biz_app: true });
    if (url.includes("/phone_numbers")) return response({ data: [{ id: phone }] });
    if (url.endsWith("/subscribed_apps")) {
      if (options.method === "POST") {
        subscribed = true;
        if (ambiguous) throw new Error("lost confirmation " + env.WHATSAPP_ACCESS_TOKEN);
        return response({ success: true });
      }
      return response({ data: subscribed ? [{ whatsapp_business_api_data: { id: "123" } }] : [] });
    }
    throw new Error("Unexpected request");
  };
  return { calls, http };
}
test("Configuración incompleta no consulta Meta", async () => {
  const a = api();
  assert.equal(
    (await inspectWhatsAppConnection({ ...env, WHATSAPP_APP_ID: "" }, a.http)).status,
    "configuration_missing",
  );
  assert.equal(a.calls.length, 0);
});
test("Una clave pegada con texto o caracteres ajenos no sale del servidor", async () => {
  const a = api();
  const result = await inspectWhatsAppConnection(
    { ...env, WHATSAPP_ACCESS_TOKEN: "clave: ••••• texto copiado" },
    a.http,
  );
  assert.equal(result.status, "access_denied");
  assert.ok(result.message.includes("formato"));
  assert.ok(!JSON.stringify(result).includes("texto copiado"));
  assert.equal(a.calls.length, 0);
});
test("Acceso denegado nunca devuelve el error privado del proveedor ni intenta conectar", async () => {
  const a = api({ denied: true });
  const result = await connectWhatsAppAccount(env, a.http);
  assert.equal(result.status, "access_denied");
  assert.ok(!JSON.stringify(result).includes(env.WHATSAPP_ACCESS_TOKEN));
  assert.equal(a.calls.length, 1);
});
test("Un número sin Cloud API o de otra cuenta no recibe una suscripción", async () => {
  for (const options of [{ platform: "NOT_APPLICABLE" }, { phone: "999" }]) {
    const a = api(options);
    const result = await connectWhatsAppAccount(env, a.http);
    assert.ok(["api_not_enabled", "access_denied"].includes(result.status));
    assert.ok(a.calls.every((x) => x.options.method === "GET"));
  }
});
test("La suscripción existente se comprueba sin escrituras ni mensajes", async () => {
  const a = api({ linked: true });
  const result = await connectWhatsAppAccount(env, a.http);
  assert.equal(result.status, "ready");
  assert.equal(result.sendEnabled, false);
  assert.equal(result.initialReview, true);
  assert.equal(a.calls.length, 3);
  assert.ok(a.calls.every((x) => x.options.method === "GET" && !x.url.endsWith("/messages")));
});
test("Una conexión nueva se guarda una vez y se verifica después", async () => {
  const a = api();
  assert.equal((await connectWhatsAppAccount(env, a.http)).status, "ready");
  assert.equal(a.calls.filter((x) => x.options.method === "POST").length, 1);
  assert.equal(a.calls.length, 7);
});
test("Una respuesta perdida de Meta se resuelve leyendo, sin repetir el POST", async () => {
  const a = api({ ambiguous: true });
  const result = await connectWhatsAppAccount(env, a.http);
  assert.equal(result.status, "ready");
  assert.equal(a.calls.filter((x) => x.options.method === "POST").length, 1);
  assert.ok(!JSON.stringify(result).includes(env.WHATSAPP_ACCESS_TOKEN));
});

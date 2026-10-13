import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
function load(path, extra = {}) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      module,
      exports: module.exports,
      crypto: webcrypto,
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      ...extra,
    },
  );
  return module.exports;
}
const m = load("src/lib/commercial/mail/model.ts");
test("seleccionar otra parroquia reutiliza correo sin trasladar consentimiento ni conversación", () => {
  const current = { ...m.blankMailContact(), placeId: "p1", consent: "Otorgado", consentNote: "permiso", threadId: "hilo", body: "privado", reply: "respuesta" };
  const next = m.contactForPlace(current, { id: "p2", client_id: "cli2", email: " parroquia@example.org " }, []);
  assert.equal(next.email, "parroquia@example.org");
  assert.equal(next.clientId, "cli2");
  assert.equal(next.consent, "Sin registrar");
  assert.equal(next.consentNote, "");
  assert.equal(next.threadId, "");
  assert.equal(next.body, "");
  assert.equal(next.reply, "");
  const missing = m.contactForPlace(current, { id: "p3", client_id: "", email: "" }, []);
  assert.equal(missing.email, "");
});
test("seleccionar parroquia conserva bajas y evita duplicar fichas de un correo compartido", () => {
  const saved = { ...m.blankMailContact(), placeId: "p2", email: "parroquia@example.org", state: "Baja", consent: "Revocado" };
  const p = { id: "p2", client_id: "", email: "PARROQUIA@example.org" };
  assert.equal(m.contactForPlace(m.blankMailContact(), p, [saved]), saved);
  assert.throws(() => m.contactForPlace(m.blankMailContact(), { ...p, id: "p3" }, [saved]), /ya tiene una ficha/);
});
test("no se preparan mensajes para bajas ni se permiten envíos", () => {
  const c = m.blankMailContact();
  assert.throws(() => m.prepareDraft({ ...c, state: "Baja" }, "Parroquia", "arte", "Firma"));
  assert.throws(() => m.prepareDraft({ ...c, consent: "Revocado" }, "Parroquia", "arte", "Firma"));
  assert.throws(() => m.sendMail(), /bloqueados/);
  assert.throws(() => m.prepareDraft(c, "Parroquia", "", "Firma"));
  assert.throws(() => m.prepareDraft(c, "Parroquia", "arte", "Firma", true));
});
test("la vinculación requiere conversación y remitente exactos, sin ambigüedad", () => {
  const c = { ...m.blankMailContact(), threadId: "123", email: "info@example.org" };
  const incoming = { threadId: "123", from: c.email, messageId: "1", summary: "Respuesta" };
  assert.equal(m.matchReply(incoming, [c]), c);
  assert.equal(m.matchReply({ ...incoming, from: "otro@example.org" }, [c]), null);
  assert.equal(m.matchReply(incoming, [c, { ...c, id: "2" }]), null);
});
test("exige vinculación y evidencia de consentimiento", () => {
  const c = { ...m.blankMailContact(), email: "info@example.org" };
  assert.ok(m.validateContact(c));
  assert.equal(m.validateContact({ ...c, clientId: "cli1" }), null);
  assert.ok(m.validateContact({ ...c, clientId: "cli1", consent: "Otorgado" }));
});
test("OAuth solo lectura y tokens cifrados ligados al propietario", async () => {
  let requests = 0;
  const z = load("src/lib/commercial/mail/zoho.server.ts", {
    process: {
      env: {
        ZOHO_REGION: "us",
        ZOHO_CLIENT_ID: "test",
        ZOHO_CLIENT_SECRET: "secret",
        ZOHO_REDIRECT_URI: "http://localhost:3000/callback",
        ZOHO_TOKEN_ENCRYPTION_KEY: "ab".repeat(32),
      },
    },
    fetch: () => {
      requests++;
      throw new Error("Red no permitida");
    },
  });
  const url = new URL(z.authorizationUrl("x".repeat(32)));
  assert.equal(url.searchParams.get("scope"), "ZohoMail.accounts.READ,ZohoMail.messages.READ");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("prompt"), "consent", "la reconexión debe obtener un nuevo refresh token");
  assert.throws(() => z.sendMail(), /deshabilitados/);
  const encrypted = await z.encryptToken("token-de-prueba", "owner1");
  assert.equal(await z.decryptToken(encrypted, "owner1"), "token-de-prueba");
  await assert.rejects(z.decryptToken(encrypted, "owner2"));
  assert.equal(requests, 0);
});

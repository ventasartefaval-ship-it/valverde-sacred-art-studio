import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync("src/lib/meta-ads/knowledge.server.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { module, exports: module.exports, fetch, AbortSignal, TextDecoder },
);
const { loadOfficialKnowledge, extractOfficialText } = module.exports;
test("only fixed public URLs with no credentials, redirects or cookie forwarding", async () => {
  const calls = [];
  const result = await loadOfficialKnowledge(async (url, options) => {
    calls.push({ url, options });
    const text = url.includes("253057")
      ? "Generate leads across Meta technologies"
      : url.includes("219763")
        ? "Designing A/B tests"
        : "Insights";
    return new Response(
      `<html><script>privateInstructions</script><main>${text} ${"public description ".repeat(40)}</main></html>`,
      { headers: { "content-type": "text/html" } },
    );
  }, 1800000000000);
  assert.equal(calls.length, 3);
  assert.equal(result.documents.length, 3);
  assert.equal(result.unavailable.length, 0);
  for (const { url, options } of calls) {
    assert.match(url, /^https:\/\/(www.facebookblueprint.com|developers.facebook.com)\//);
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.headers.Cookie, undefined);
  }
  assert.ok(result.documents.every((d) => !d.text.includes("privateInstructions")));
  assert.ok(result.documents.every((d) => d.text.length <= 2200));
});
test("login, blocks, redirects and oversized responses never become verified sources", async () => {
  assert.equal(
    extractOfficialText("Thanks for visiting. Insights " + "x".repeat(200), "Insights"),
    null,
  );
  assert.equal(extractOfficialText("Wrong page " + "x".repeat(200), "Insights"), null);
  const result = await loadOfficialKnowledge(async (url) =>
    url.includes("253057")
      ? new Response("Login", { status: 302, headers: { location: "https://evil.test" } })
      : url.includes("219763")
        ? new Response("x".repeat(512001), { headers: { "content-type": "text/html" } })
        : new Response("Insights temporarily blocked " + "x".repeat(200), {
            headers: { "content-type": "text/html" },
          }),
  );
  assert.equal(result.documents.length, 0);
  assert.equal(result.unavailable.length, 3);
});

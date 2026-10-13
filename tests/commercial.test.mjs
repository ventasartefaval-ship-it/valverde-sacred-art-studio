import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
const module = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(readFileSync("src/lib/commercial/model.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
  { module, exports: module.exports, URL },
);
const { blankPlace, validatePlace, directionsUrl } = module.exports;
test("ubicaciones incompletas o inválidas no se guardan", () => {
  const p = { ...blankPlace(), name: "Parroquia de prueba" };
  assert.equal(validatePlace(p), null);
  assert.ok(validatePlace({ ...p, latitude: -2 }));
  assert.ok(validatePlace({ ...p, latitude: NaN, longitude: -79 }));
  assert.ok(validatePlace({ ...p, latitude: -91, longitude: -79 }));
  assert.equal(validatePlace({ ...p, latitude: -2.1, longitude: -79.9 }), null);
  assert.equal(directionsUrl(p), null);
});
test("Google Maps permite solo enlaces seguros y coordenadas explícitas", () => {
  const p = { ...blankPlace(), name: "Prueba" };
  for (const url of [
    "javascript:alert(1)",
    "https://maps.app.goo.gl.evil.example/a",
    "https://example.com",
  ])
    assert.ok(validatePlace({ ...p, maps_url: url }));
  const maps = "https://maps.app.goo.gl/test";
  assert.equal(directionsUrl({ ...p, maps_url: maps }), maps);
  assert.match(
    directionsUrl({ ...p, latitude: -2.1, longitude: -79.9 }),
    /destination=-2.1%2C-79.9/,
  );
});
test("directorio oficial no duplica parroquias ni incluye datos comerciales inventados", () => {
  const rows = JSON.parse(readFileSync("src/lib/commercial/directory.json", "utf8"));
  assert.equal(rows.length, 163);
  assert.equal(rows.filter((r) => r.email).length, 92);
  assert.equal(new Set(rows.map((r) => r.source_id)).size, rows.length);
  for (const r of rows) {
    assert.ok(r.name);
    assert.equal(r.seller_id, undefined);
    assert.equal(r.visits, undefined);
    assert.equal(validatePlace({ ...blankPlace(), ...r }), null);
  }
});

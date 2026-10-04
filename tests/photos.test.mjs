import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
function model() {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync("src/lib/photos/model.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    { module, exports: module.exports },
  );
  return module.exports;
}
test("solo fotos permitidas; rechaza documentos, SVG, vacíos y tamaño excesivo", () => {
  const { validatePhotoFile } = model();
  for (const type of ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"])
    assert.equal(validatePhotoFile({ name: "foto", size: 100, type }), null);
  for (const type of ["application/pdf", "image/svg+xml", "text/html", "application/octet-stream"])
    assert.ok(validatePhotoFile({ name: "foto.jpg", size: 100, type }));
  assert.ok(validatePhotoFile({ name: "foto.jpg", size: 0, type: "image/jpeg" }));
  assert.ok(validatePhotoFile({ name: "foto.jpg", size: 21 * 1024 * 1024, type: "image/jpeg" }));
});
function repo({ insertError = false, references = [] } = {}) {
  const calls = [];
  const table = {};
  let mode = "";
  for (const op of ["select", "insert", "update", "eq", "is", "limit", "order"])
    table[op] = (...args) => {
      calls.push([op, ...args]);
      if (op === "insert") mode = "insert";
      if (op === "update") mode = "update";
      if (op === "select" && mode !== "update") mode = "select";
      return table;
    };
  table.single = async () => ({ data: { id: "id" }, error: null });
  table.then = (ok, bad) =>
    Promise.resolve(
      mode === "insert" ? { error: insertError ? {} : null } : { data: references, error: null },
    ).then(ok, bad);
  const supabase = {
    from: () => table,
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    storage: {
      from: () => ({
        upload: async (...a) => {
          calls.push(["upload", ...a]);
          return { error: null };
        },
        remove: async (...a) => {
          calls.push(["remove", ...a]);
          return { error: null };
        },
      }),
    },
    rpc: async (...a) => {
      calls.push(["rpc", ...a]);
      return { error: null };
    },
  };
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync("src/lib/photos/repo.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      module,
      exports: module.exports,
      crypto: { randomUUID: () => "random" },
      require: (id) =>
        id.endsWith("/client")
          ? { supabase }
          : { preparePhoto: async () => new Blob(["jpeg"], { type: "image/jpeg" }) },
    },
  );
  return { ...module.exports, calls };
}
test("subida almacena binario y solo referencia en tabla; limpia archivo si falla el registro", async () => {
  const h = repo({ insertError: true });
  await assert.rejects(
    h.uploadPhoto("quote", "q", { name: "foto.jpg" }, "Referencia del cliente", "2026-10-03"),
    /asociar/,
  );
  assert.equal(h.calls.find((c) => c[0] === "upload")[1], "owner/random.jpg");
  const data = h.calls.find((c) => c[0] === "insert")[1];
  assert.equal(data.path, "owner/random.jpg");
  assert.equal(data.entity_id, "q");
  assert.ok(!JSON.stringify(data).includes("base64"));
  assert.equal(h.calls.filter((c) => c[0] === "remove").length, 1);
});
test("borrar foto no borra archivo compartido; última referencia libera objeto", async () => {
  const shared = repo({ references: [{ id: "other" }] });
  await shared.removePhoto({ id: "photo", updated_at: "version", path: "owner/photo.jpg" });
  assert.equal(shared.calls.filter((c) => c[0] === "remove").length, 0);
  const last = repo();
  await last.removePhoto({ id: "photo", updated_at: "version", path: "owner/photo.jpg" });
  assert.equal(last.calls.filter((c) => c[0] === "remove").length, 1);
  assert.ok(last.calls.some((c) => c[0] === "eq" && c[1] === "updated_at" && c[2] === "version"));
});
test("principal se asigna mediante operación atómica", async () => {
  const h = repo();
  await h.primaryPhoto({ id: "photo" });
  assert.equal(h.calls[0][1], "set_primary_work_photo");
});

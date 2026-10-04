import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(import.meta.url);
const pdf = path.dirname(require.resolve("pdfjs-dist/package.json"));
const core = path.dirname(
  require.resolve("tesseract.js-core/package.json", {
    paths: [path.dirname(require.resolve("tesseract.js/package.json"))],
  }),
);
const root = "public/document-runtime";
await mkdir(root, { recursive: true });
for (const folder of ["wasm", "cmaps", "standard_fonts"])
  await cp(path.join(pdf, folder), path.join(root, "pdf", folder), { recursive: true });
await mkdir(path.join(root, "ocr"), { recursive: true });
for (const file of ["tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm"])
  await cp(path.join(core, file), path.join(root, "ocr", file));

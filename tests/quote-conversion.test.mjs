// Ejecutar: node --test tests/quote-conversion.test.mjs
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const quote = {
  id: "a691ec32-277e-44a3-920c-fdbbe22d6bd3",
  code: "COT-2026-0001",
  clientId: "",
  sellerId: "",
  workName: "Obra de prueba",
  workType: "Escultura",
  dimensions: "40 × 60 cm",
  salesOrigin: "Referido",
  salesOriginDetail: "Referencia registrada",
  description: "",
  date: "2026-09-24",
  materialsCost: 100,
  laborCost: 50,
  moldCost: 0,
  otherCost: 0,
  indirectPercent: 12,
  multiplier: 3,
  manualPrice: null,
  advancePercent: 50,
  commissionPercent: 0,
  status: "Aceptada",
};

function harness(initialProjects = []) {
  const states = [],
    refs = [],
    calls = [];
  let stateIndex = 0,
    refIndex = 0;
  let complete, fail;
  const pending = new Promise((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  const react = {
    createContext: () => ({ Provider: "provider" }),
    useState(initial) {
      const i = stateIndex++;
      if (!(i in states)) states[i] = i === 1 ? "test-owner" : initial;
      return [
        states[i],
        (value) => {
          states[i] = value;
        },
      ];
    },
    useRef(initial) {
      return (refs[refIndex++] ??= { current: initial });
    },
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useEffect: () => {},
  };
  const cache = new Map();
  function load(path) {
    if (cache.has(path)) return cache.get(path).exports;
    const module = { exports: {} };
    cache.set(path, module);
    const code = ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    const require = (id) => {
      if (id === "react") return react;
      if (id === "react/jsx-runtime") return { jsx: (_, props) => props.value };
      if (id === "sonner")
        return {
          toast: {
            error() {
              throw new Error("No usar el guardado general");
            },
          },
        };
      if (id === "@/integrations/supabase/client")
        return {
          supabase: {
            rpc: (...args) => {
              calls.push(args);
              return pending;
            },
          },
        };
      const base = resolve(dirname(path), id);
      return load(existsSync(`${base}.ts`) ? `${base}.ts` : `${base}.tsx`);
    };
    vm.runInNewContext(
      code,
      { module, exports: module.exports, require, crypto: globalThis.crypto, console },
      { filename: path },
    );
    return module.exports;
  }
  const repo = load(resolve(root, "src/lib/supabase-repo.ts"));
  repo.emptyData.quotes = [structuredClone(quote)];
  repo.emptyData.projects = structuredClone(initialProjects);
  let persisted = repo.emptyData;
  repo.syncData = async (_before, after) => {
    persisted = after;
  };
  repo.loadAll = async () => persisted;
  const { StoreProvider } = load(resolve(root, "src/lib/store.tsx"));
  return {
    calls,
    complete: (code) => complete({ data: code, error: null }),
    fail: (message) => fail(new Error(message)),
    render() {
      stateIndex = 0;
      refIndex = 0;
      return StoreProvider({ children: null });
    },
  };
}

test("espera confirmación, usa UUID y bloquea llamadas simultáneas", async () => {
  const h = harness();
  const store = h.render();
  const conversion = store.convertQuoteToProject(quote.id);
  assert.equal(h.render().projects.length, 0);
  assert.equal(h.render().convertingQuoteId, quote.id);
  await assert.rejects(store.convertQuoteToProject(quote.id), /conversión en curso/);
  assert.equal(h.calls.length, 1);
  const [name, args] = h.calls[0];
  assert.equal(name, "convert_quote_to_project");
  assert.equal(args.p_project.commission_basis, "profit");
  assert.equal(args.p_steps.length, 11);
  for (const step of args.p_steps) {
    assert.match(step.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.equal(step.project_id, args.p_project.id);
  }
  assert.equal(new Set(args.p_steps.map((step) => step.id)).size, 11);
  h.complete("PRO-2026-0042");
  const project = await conversion;
  const after = h.render();
  assert.equal(project.code, "PRO-2026-0042");
  assert.equal(project.commissionBasis, "profit");
  assert.equal(project.dimensions, "40 × 60 cm");
  assert.equal(args.p_project.dimensions, "40 × 60 cm");
  assert.equal(project.salesOrigin, "Referido");
  assert.equal(project.salesOriginDetail, "Referencia registrada");
  assert.equal(args.p_project.sales_origin, "Referido");
  assert.equal(args.p_expected_quote.sales_origin_detail, "Referencia registrada");
  assert.equal(after.projects.length, 1);
  assert.equal(after.productionSteps.length, 11);
  assert.equal(after.quotes[0].projectId, project.id);
  assert.equal(after.convertingQuoteId, null);
  assert.equal(await after.convertQuoteToProject(quote.id), null);
  assert.equal(h.calls.length, 1);
});

test("un fallo no publica proyectos ni etapas y libera el bloqueo", async () => {
  const h = harness();
  const conversion = h.render().convertQuoteToProject(quote.id);
  h.fail("Fallo de conexión");
  await assert.rejects(conversion, /Fallo de conexión/);
  const after = h.render();
  assert.equal(after.projects.length, 0);
  assert.equal(after.productionSteps.length, 0);
  assert.equal(after.quotes[0].projectId, undefined);
  assert.equal(after.convertingQuoteId, null);
});

test("una respuesta sin confirmación nunca se interpreta como éxito", async () => {
  const h = harness();
  const conversion = h.render().convertQuoteToProject(quote.id);
  h.complete(null);
  await assert.rejects(conversion, /No se recibió la confirmación/);
  assert.equal(h.render().projects.length, 0);
  assert.equal(h.render().convertingQuoteId, null);
});

test("solo proyectos nuevos reciben utilidad; editar conserva la regla previa", async () => {
  const legacy = { id: "old", code: "PRO-2026-0001", name: "Existente", payments: [], advance: 0 };
  const h = harness([legacy]);
  await h.render().saveProject({ ...legacy, commissionBasis: "profit" });
  assert.equal(h.render().projects.find((p) => p.id === "old").commissionBasis, "collections");
  await h.render().saveProject({ ...legacy, id: "new", code: "" });
  assert.equal(h.render().projects.find((p) => p.id === "new").commissionBasis, "profit");
  await h.render().saveProject({
    ...h.render().projects.find((p) => p.id === "new"),
    commissionBasis: "collections",
  });
  assert.equal(h.render().projects.find((p) => p.id === "new").commissionBasis, "profit");
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import vm from "node:vm";
import ts from "typescript";

function harness(initial, { fail = false } = {}) {
  const cache = new Map(),
    writes = [];
  let saved = structuredClone(initial);
  function load(path) {
    if (cache.has(path)) return cache.get(path).exports;
    const module = { exports: {} };
    cache.set(path, module);
    const require = (id) => {
      if (id === "react")
        return {
          createContext: () => ({ Provider: "provider" }),
          useState: (v) => [v, () => {}],
          useRef: (v) => ({ current: v }),
          useCallback: (f) => f,
          useMemo: (f) => f(),
          useEffect: () => {},
        };
      if (id === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }) };
      if (id === "sonner") return { toast: { error: () => {} } };
      if (id === "@/integrations/supabase/client") return { supabase: {} };
      if (id === "./supabase-repo")
        return {
          emptyData: initial,
          loadAll: async () => saved,
          syncData: async (before, after) => {
            if (fail) throw new Error("No connection");
            writes.push({ before: structuredClone(before), after: structuredClone(after) });
            saved = structuredClone(after);
          },
        };
      if (/\.(jpg|png)$/.test(id)) return id;
      const base = id.startsWith("@/") ? resolve("src", id.slice(2)) : resolve(dirname(path), id);
      return load(existsSync(base + ".ts") ? base + ".ts" : base + ".tsx");
    };
    vm.runInNewContext(
      ts.transpileModule(readFileSync(path, "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText,
      { module, exports: module.exports, require, console },
    );
    return module.exports;
  }
  return { load, writes, saved: () => saved };
}
const oldStep = {
  id: "s1",
  projectId: "p1",
  name: "Pintura",
  order: 1,
  status: "Terminada",
  responsible: "Tulio",
  doneDate: "2026-10-01",
  notes: "Histórico",
  plannedDate: "2026-10-02",
};
const initial = () => ({
  projects: [
    {
      id: "p1",
      price: 100,
      payments: [{ id: "pay1", amount: 40 }],
      commissionRate: 15,
      files: [{ id: "f1", name: "histórico.pdf" }],
    },
  ],
  productionSteps: [structuredClone(oldStep)],
  expenses: [{ id: "cost1", amount: 20 }],
  laborEntries: [],
  commissionPayments: [{ id: "commission1", amount: 5 }],
});
const store = (h) =>
  h.load(resolve("src/lib/store.tsx")).StoreProvider({ children: null }).props.value;

test("plantilla conserva etapas históricas y no escribe si la obra ya tiene etapas", async () => {
  const data = initial(),
    h = harness(data);
  assert.equal(await store(h).seedProductionSteps("p1", "Escultura", "2026-10-10"), false);
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.saved(), data);
});
test("plantilla nueva respeta tipo de obra, otras etapas y rechaza una segunda aplicación", async () => {
  const h = harness(initial()),
    api = store(h);
  assert.equal(
    await api.seedProductionSteps("p2", "Óleo sobre lienzo o tabla", "2026-10-10"),
    true,
  );
  const steps = h.saved().productionSteps;
  assert.deepEqual(
    steps.find((s) => s.id === "s1"),
    oldStep,
  );
  assert.ok(steps.some((s) => s.projectId === "p2" && /Barnizado/.test(s.name)));
  assert.ok(!steps.some((s) => s.projectId === "p2" && /molde|Fundición/.test(s.name)));
  assert.equal(await api.seedProductionSteps("p2", "Escultura", "2026-10-10"), false);
  assert.equal(h.writes.length, 1);
});
test("editar etapa y entrega conserva pagos, costos, comisiones y referencias históricas", async () => {
  const data = initial(),
    h = harness(data),
    api = store(h);
  await api.saveProductionStep({ ...oldStep, responsible: "Otro responsable" });
  await api.setProjectDelivery("p1", { date: "2026-10-10", receivedBy: "Cliente" });
  assert.equal(h.saved().productionSteps[0].responsible, "Otro responsable");
  assert.deepEqual(h.saved().projects[0].payments, data.projects[0].payments);
  assert.deepEqual(h.saved().projects[0].files, data.projects[0].files);
  assert.equal(h.saved().projects[0].commissionRate, 15);
  assert.deepEqual(h.saved().expenses, data.expenses);
  assert.deepEqual(h.saved().commissionPayments, data.commissionPayments);
});
test("fallo de persistencia se propaga sin éxito ni cambio local de etapas", async () => {
  const data = initial(),
    h = harness(data, { fail: true });
  await assert.rejects(
    store(h).saveProductionStep({ ...oldStep, status: "Pendiente" }),
    /No connection/,
  );
  assert.deepEqual(h.saved(), data);
});
test("expediente usa IDs y separa documentos del cliente, de otras obras y sin archivo", () => {
  const h = harness({});
  const { projectDocumentGroups } = h.load(resolve("src/lib/documents/project-links.ts"));
  const docs = [
    { id: "own", project_id: "p1", client_id: "c1", path: "original.pdf" },
    { id: "client", project_id: "", client_id: "c1", path: null },
    { id: "other", project_id: "p2", client_id: "c1", dossier_id: "d1" },
    { id: "dossier", project_id: "", client_id: "", dossier_id: "d1" },
    { id: "same-name", title: "p1", project_id: "", client_id: "c2" },
  ];
  const groups = projectDocumentGroups(
    docs,
    [{ id: "d1", project_id: "p1", client_id: "c1" }],
    "p1",
    "c1",
  );
  assert.equal(groups.project.map((d) => d.id).join(","), "own,dossier");
  assert.equal(groups.client.map((d) => d.id).join(","), "client,other");
  assert.equal(groups.project[0], docs[0]); // original reference, never a copy or upload
});

test("nueva versión invalida aprobación; sin datos no se inventa alerta roja", () => {
  const { sketchApproved, productionAlerts } = harness({}).load(
    resolve("src/lib/projects/model.ts"),
  );
  const p = {
    id: "p",
    clientId: "c",
    workType: "Escultura",
    sketchRequirement: "required",
    status: "En boceto",
  };
  const approved = {
    project_id: "p",
    version: 1,
    approved_at: "2026-10-01",
    client_id: "c",
    acceptance: "WhatsApp",
    evidence_photo_id: "e",
  };
  assert.equal(sketchApproved(p, [approved]), true);
  assert.equal(sketchApproved(p, [approved, { project_id: "p", version: 2 }]), false);
  assert.equal(sketchApproved({ ...p, clientId: "otro" }, [approved]), false);
  assert.equal(productionAlerts([p], [], [], "2026-10-10")[0].red, true);
  assert.equal(productionAlerts([p], [], [], "2026-10-10", false).length, 0);
});

test("IA exige desambiguar fotos y responsables, y enlaza únicamente fotografías reales", () => {
  const { projectManagementAnswer: answer } = harness({}).load(
    resolve("src/lib/projects/assistant.ts"),
  );
  const data = {
    projects: [
      { id: "p1", name: "Virgen Azul" },
      { id: "p2", name: "Virgen Blanca" },
    ],
    productionSteps: [
      { id: "s1", projectId: "p1", responsible: "Tulio Pérez", name: "Lijado" },
      { id: "s2", projectId: "p2", responsible: "Tulio Ruiz", name: "Lijado" },
    ],
    expenses: [],
    laborEntries: [],
  };
  assert.match(
    answer("Muéstrame la fotografía de la Virgen", data, [], "2026-10-10").text,
    /varias obras/,
  );
  assert.match(
    answer("Qué trabajos tiene Tulio", data, [], "2026-10-10").text,
    /varios responsables/,
  );
  assert.equal(answer("Foto de Virgen Azul", data, [], "2026-10-10", []).kind, "missing");
  const result = answer("Foto de Virgen Azul", data, [], "2026-10-10", [
    { id: "f1", entity_kind: "project", entity_id: "p1", original_name: "obra.jpg" },
    { id: "f2", entity_kind: "project", entity_id: "p2" },
  ]);
  assert.equal(result.sources.length, 1);
  assert.match(result.sources[0].href, /proyecto=p1&pestana=gallery&foto=f1/);
});

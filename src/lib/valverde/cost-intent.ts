/**
 * Interpretación local (sin servicios externos) de pedidos como
 * «Registra un costo de 80 dólares a Tulio por lijado de la escultura de San Sebastián»
 * o «Registra un gasto operativo de 25 dólares en transporte».
 *
 * Nunca inventa datos: lo que no se dice o no se resuelve sin ambigüedad queda vacío
 * y se pide precisión. Nunca guarda: solo propone una ficha para confirmar.
 */
import { GENERAL_CATEGORIES, type LaborRole, type ProductionStage } from "@/lib/types";

export type CostKind = "produccion" | "mano_obra" | "operativo";

export const COST_KIND_LABEL: Record<CostKind, string> = {
  produccion: "Costo de producción",
  mano_obra: "Mano de obra",
  operativo: "Gasto operativo",
};

export interface CostDraft {
  /** Id fijo de la ficha: se usa como clave del registro para evitar duplicados. */
  id: string;
  kind: CostKind;
  amount: number;
  concept: string;
  date: string;
  person: string;
  projectId: string;
  stage: ProductionStage | "";
  role: LaborRole | "";
  category: string;
}

export interface IntentContext {
  projects: { id: string; name: string; code?: string; status?: string }[];
  knownPeople: string[];
  today: string;
}

export type IntentResult =
  | { kind: "none" }
  | { kind: "unsupported"; message: string }
  | { kind: "clarify"; message: string }
  | { kind: "draft"; draft: Omit<CostDraft, "id">; notes: string[] };

/** Fecha local de Guayaquil en formato AAAA-MM-DD. */
export function guayaquilToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9$.,/\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const GENERIC = new Set(
  "escultura esculturas imagen obra obras oleo lienzo tabla mural restauracion cuadro proyecto para con por del de la las los el san santa santo virgen nuestra senora cm metros".split(
    " ",
  ),
);

const ACTIVITIES: { re: RegExp; stage: ProductionStage; role: LaborRole }[] = [
  { re: /\blij/, stage: "C. Acabado", role: "Acabado" },
  { re: /\b(pint|policrom|acabad|patin|dorad)/, stage: "C. Acabado", role: "Acabado" },
  { re: /\b(fundi|vaciad|copia)/, stage: "B. Copia / Fundición", role: "Fundición" },
  { re: /\bdesmold/, stage: "B. Copia / Fundición", role: "Fundición" },
  { re: /\bmodel/, stage: "A. Molde", role: "Modelado" },
  { re: /\bmolde/, stage: "A. Molde", role: "Fundición" },
  { re: /\binstala/, stage: "F. Otros", role: "Instalación" },
  { re: /\b(transport|flete|envio)/, stage: "E. Transporte", role: "Otros" },
];

const WORK_VERB =
  /\b(lij|pint|policrom|acabad|patin|dorad|fundi|vaciad|desmold|model|instala|ayudant|jornada|trabajo)/;

function parseAmount(t: string): number | null {
  const m =
    t.match(/\$\s*(\d+(?:[.,]\d{1,2})?)/) ??
    t.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:dolares|dolar|usd|\$)/);
  if (m) return Number(m[1]!.replace(",", "."));
  const nums = t.match(/\b\d+(?:[.,]\d{1,2})?\b/g);
  if (nums && nums.length === 1) return Number(nums[0]!.replace(",", "."));
  return null;
}

function parseDate(t: string, today: string): string {
  if (/\bayer\b/.test(t)) {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  const m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if (m) {
    const y = m[3] ?? today.slice(0, 4);
    return `${y}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  }
  return today;
}

function matchProjects(t: string, projects: IntentContext["projects"]) {
  const words = new Set(t.split(" "));
  let best: { score: number; ids: string[] } = { score: 0, ids: [] };
  for (const p of projects) {
    if (p.code && t.includes(norm(p.code))) return [p.id];
    const tokens = norm(p.name)
      .split(" ")
      .filter((w) => w.length >= 4 && !GENERIC.has(w) && !/^\d/.test(w));
    if (!tokens.length) continue;
    const score = tokens.filter((w) => words.has(w)).length;
    if (score === 0) continue;
    if (score > best.score) best = { score, ids: [p.id] };
    else if (score === best.score) best.ids.push(p.id);
  }
  return best.ids;
}

function findPerson(original: string, t: string, known: string[]): string {
  for (const k of known) {
    const nk = norm(k);
    if (nk && new RegExp(`\\b(a|para|de) ${nk}\\b`).test(t)) return k;
  }
  const m = original.match(/\b(?:a|para)\s+([A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)?)/);
  return m ? m[1]! : "";
}

function extractConcept(t: string): string {
  const m = t.match(
    /\b(?:por|en|de)\s+(?!\d)([a-z][a-z\s]*?)(?=\s+(?:de la|del|de el|para|a |el dia|hoy|ayer)\b|$)/,
  );
  if (!m) return "";
  const c = m[1]!.replace(/\b(dolares|dolar|usd|costo|gasto|operativo)\b/g, "").trim();
  if (!c || /^(produccion|mano de obra)$/.test(c)) return "";
  return c.charAt(0).toUpperCase() + c.slice(1);
}

export function parseCostIntent(original: string, ctx: IntentContext): IntentResult {
  const t = norm(original);
  const isRegister = /\b(registr|anot|apunt|agreg|carg)\w*\b/.test(t);
  const mentionsCost = /\b(costo|gasto|mano de obra)\b/.test(t);
  if (!isRegister) return { kind: "none" };
  if (/\b(abono|pago|pague|pagar|cobro)\b/.test(t) && !mentionsCost)
    return {
      kind: "unsupported",
      message:
        "Por ahora solo puedo registrar **costos y gastos**. Los pagos y abonos se registran desde Proveedores y Pagos o Proyectos.",
    };
  if (!mentionsCost) return { kind: "none" };

  // Clasificación
  let kind: CostKind | null = null;
  if (/\bgasto(s)? (operativo|operacional|general|del taller)\b/.test(t)) kind = "operativo";
  else if (/\bmano de obra\b/.test(t)) kind = "mano_obra";
  else if (/\bcosto\b/.test(t)) kind = "produccion";

  const amount = parseAmount(t);
  const date = parseDate(t, ctx.today);
  const person = findPerson(original, t, ctx.knownPeople);
  const concept = extractConcept(t);
  const act = ACTIVITIES.find((a) => a.re.test(t));

  if (kind === "produccion" && person && WORK_VERB.test(t)) kind = "mano_obra";

  if (!kind)
    return {
      kind: "clarify",
      message:
        "¿Cómo clasifico este gasto? Indíquelo así: **«costo de producción»** (de una obra), **«mano de obra»** o **«gasto operativo»** (del taller). No he guardado nada.",
    };

  const missing: string[] = [];
  if (amount == null || !(amount > 0)) missing.push("el **importe** en dólares");
  if (!concept) missing.push("el **concepto** (por ejemplo, «por lijado» o «en transporte»)");

  let projectId = "";
  if (kind !== "operativo") {
    const ids = matchProjects(t, ctx.projects);
    if (ids.length > 1) {
      const names = ids
        .map((id) => ctx.projects.find((p) => p.id === id))
        .map((p) => `- ${p?.code ? `${p.code} · ` : ""}${p?.name}`);
      return {
        kind: "clarify",
        message: [
          "Encontré varias obras que coinciden. ¿A cuál corresponde?",
          "",
          ...names,
          "",
          "No he guardado nada.",
        ].join("\n"),
      };
    }
    if (ids.length === 1) projectId = ids[0]!;
    else missing.push("la **obra o proyecto** al que corresponde");
  }

  if (missing.length)
    return {
      kind: "clarify",
      message: `Para preparar el registro me falta ${missing.join(" y ")}. No he guardado nada.`,
    };

  const notes: string[] = [];
  let stage: ProductionStage | "" = "";
  let role: LaborRole | "" = "";
  let category = "";
  if (kind === "mano_obra") {
    stage = "D. Mano de obra";
    role = act?.role ?? "";
    if (!person) notes.push("Indique quién realizó el trabajo.");
  } else if (kind === "produccion") {
    stage = act?.stage ?? "";
  } else {
    const nc = norm(concept);
    category = GENERAL_CATEGORIES.find((c) => nc.includes(norm(c))) ?? "";
  }
  if (person && !ctx.knownPeople.some((k) => norm(k) === norm(person)))
    notes.push(
      `«${person}» no figura entre sus proveedores ni su personal: se guardará solo como nombre en el registro, sin crear ficha de proveedor.`,
    );

  return {
    kind: "draft",
    draft: {
      kind,
      amount: amount as number,
      concept,
      date,
      person,
      projectId,
      stage,
      role,
      category,
    },
    notes,
  };
}

/** Campos obligatorios que faltan antes de permitir confirmar. */
export function draftMissing(d: CostDraft): string[] {
  const m: string[] = [];
  if (!(d.amount > 0)) m.push("importe");
  if (!d.concept.trim()) m.push("concepto");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) m.push("fecha");
  if (d.kind !== "operativo" && !d.projectId) m.push("obra");
  if (d.kind === "produccion" && !d.stage) m.push("etapa");
  if (d.kind === "mano_obra" && !d.person.trim()) m.push("persona");
  if (d.kind === "mano_obra" && !d.role) m.push("tipo de trabajo");
  if (d.kind === "operativo" && !d.category) m.push("categoría");
  return m;
}

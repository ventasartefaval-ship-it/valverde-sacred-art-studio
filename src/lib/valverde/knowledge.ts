export const KNOWLEDGE_CATEGORIES = [
  "Procedimiento",
  "Error",
  "Precios",
  "Calidad",
  "Ventas",
  "Clientes",
] as const;
export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number];
export interface KnowledgeEntry {
  id: string;
  title: string;
  category: KnowledgeCategory;
  content: string;
  context: string;
  tags: string[];
  source: string;
  author: string;
  knowledge_date: string;
  status: "Borrador" | "Validado";
  created_at: string;
  updated_at: string;
}
export type KnowledgeDraft = Omit<KnowledgeEntry, "id" | "created_at" | "updated_at">;
export const emptyKnowledge: KnowledgeDraft = {
  title: "",
  category: "Procedimiento",
  content: "",
  context: "",
  tags: [],
  source: "",
  author: "",
  knowledge_date: "",
  status: "Borrador",
};
export function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
const stop = new Set(
  "que como cual cuales cuando donde cuanto cuantos cuanta cuantas para por con sin del las los una uno unos unas este esta estos estas sobre tiene tengo hay utilizar usando valverde cerebro conocimiento consultar procedimiento regla tecnica registrado registrada informacion necesito quiero saber puedo puede debo debe hacer".split(
    " ",
  ),
);
export function searchKnowledge(entries: KnowledgeEntry[], query: string, validatedOnly = true) {
  const tokens = [...new Set(normalize(query).match(/[a-z0-9]+/g) ?? [])].filter(
    (t) => t.length > 2 && !stop.has(t),
  );
  if (!tokens.length) return [];
  return entries
    .filter((e) => !validatedOnly || isValidatedKnowledge(e))
    .map((entry) => {
      const title = normalize(`${entry.title} ${entry.tags.join(" ")}`);
      const body = normalize(`${entry.content} ${entry.context}`);
      const matches = tokens.filter((t) => title.includes(t) || body.includes(t));
      return {
        entry,
        score: matches.length / tokens.length,
        weight: matches.reduce((s, t) => s + (title.includes(t) ? 2 : 1), 0),
      };
    })
    .filter((r) => r.score >= 0.6)
    .sort((a, b) => b.score - a.score || b.weight - a.weight)
    .slice(0, 5)
    .map((r) => r.entry);
}
export function isValidatedKnowledge(entry: KnowledgeEntry) {
  return entry.status === "Validado" && validateKnowledge(entry) === null;
}
export function knowledgeToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function validateKnowledge(draft: KnowledgeDraft) {
  if (!draft.title.trim() || !draft.content.trim())
    return "Escriba un título y el conocimiento que desea registrar.";
  if (!draft.author?.trim()) return "Indique el autor del conocimiento.";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(draft.knowledge_date ?? "") ||
    Number.isNaN(Date.parse(draft.knowledge_date)) ||
    new Date(draft.knowledge_date).toISOString().slice(0, 10) !== draft.knowledge_date
  )
    return "Indique una fecha válida para el conocimiento.";
  if (!KNOWLEDGE_CATEGORIES.includes(draft.category)) return "Seleccione una categoría válida.";
  if (draft.status !== "Borrador" && draft.status !== "Validado") return "Estado no válido.";
  if (draft.status === "Validado" && !draft.source.trim())
    return "Indique la fuente o experiencia que respalda este conocimiento antes de validarlo.";
  return null;
}

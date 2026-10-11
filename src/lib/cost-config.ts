import { PANEL_STAGES, PRODUCTION_STAGES, categoriesFor, type WorkType } from "./types";

export const OPERATING_CATEGORIES = [
  "Publicidad",
  "Internet",
  "Suscripciones",
  "Servicios",
  "Gasolina general",
  "Papelería",
  "Administración",
  "Mantenimiento del taller",
  "Otros gastos operativos",
];
export const OIL_STAGES = [
  "Soporte y preparación",
  "Dibujo y composición",
  "Pintura",
  "Acabado y protección",
  "Marco / enmarcado",
  "Mano de obra",
  "Transporte / instalación",
  "Otros",
];
export const GLASS_STAGES: Record<string, string[]> = {
  Arte: ["Elaboración del arte", "Aprobación del arte", "Otros"],
  Producción: ["Elaboración de plantilla", "Producción / elaboración del vitral", "Otros"],
  Instalación: ["Instalación", "Otros"],
  Otros: ["Otros"],
};
export const PANEL_CATEGORY_STAGES: Record<string, string[]> = {
  Imagen: ["Diseño de la imagen", "Imagen en alta calidad", "Otros"],
  "Producción en Fairis": ["Producción en Fairis", "Otros"],
  "Transporte e instalación": ["Transporte", "Instalación", "Otros"],
  Otros: ["Otros"],
};
const CONFIG: Partial<Record<WorkType, string[]>> = {
  Escultura: PRODUCTION_STAGES,
  "Paneles de vidrio": PANEL_STAGES,
  "Óleo sobre lienzo o tabla": OIL_STAGES,
  Vitral: [...new Set(Object.values(GLASS_STAGES).flat())],
};
export function costStages(type?: WorkType, category?: string): string[] {
  if (!type) return [];
  if (type === "Paneles de vidrio" && category) return PANEL_CATEGORY_STAGES[category] ?? [];
  if (type === "Vitral" && category) return GLASS_STAGES[category] ?? [];
  return CONFIG[type] ?? ["Otros"];
}
export function costCategories(type?: WorkType): string[] {
  return type ? categoriesFor(type) : [];
}
export function changeCostProject<
  T extends { projectId: string; stage: string; category?: string; productionStepId?: string | undefined },
>(entry: T, projectId: string, type?: WorkType): T {
  const categories = costCategories(type);
  const category = entry.category && categories.includes(entry.category) ? entry.category : "";
  const stages = costStages(type, category);
  return {
    ...entry,
    projectId,
    ...(entry.productionStepId !== undefined && entry.projectId !== projectId ? { productionStepId: "" } : {}),
    ...(entry.category !== undefined ? { category } : {}),
    stage: stages.includes(entry.stage) ? entry.stage : "",
  };
}

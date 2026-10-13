import type { Client, Project } from "@/lib/types";
import { normalizeCommand } from "./voice-commands";
export const PROJECT_VOICE_DRAFT = "valverde-project-voice-draft";
export function isProjectCommand(text: string) {
  return /\b(crea|crear|cree|registra|registrar|registre|ingresa|ingrese|agrega)\s+(?:un\s+)?(?:nuevo\s+)?proyecto\b/.test(normalizeCommand(text));
}
/** Resolves only unique existing clients. No writes and no invented names or dates. */
export function projectVoiceDraft(text: string, clients: Pick<Client, "id" | "name" | "organization">[]): Partial<Project> {
  const n = normalizeCommand(text);
  const body = text.replace(/^.*?\b(?:proyecto)\s*(?:llamado\s+|de nombre\s+)?/i, "");
  const name = body.split(/\s*,\s*|\s+para\s+|\s+por\s+|\s+tipo\s+|\s+de producción propia|\s+con (?:precio|entrega|inicio)/i)[0]!.trim();
  const matches = clients.filter(c => [c.name, c.organization].some(v => {
    const value = normalizeCommand(v || "");
    return value.length > 2 && (" " + n.replace(/[,.;:!?]/g, " ") + " ").includes(" " + value + " ");
  }));
  const unique = matches.length === 1 ? matches[0]!.id : "";
  const money = n.match(/\b(?:precio(?: de)?|por)\s*\$?(\d+(?:[.,]\d{1,2})?)(?=\s|,|$)/);
  const workType = /\bmural\b/.test(n) ? "Mural" : /\boleo\b/.test(n) ? "Óleo sobre lienzo o tabla" : /\bescultura\b/.test(n) ? "Escultura" : /\bvitral\b/.test(n) ? "Vitral" : /\brestauracion\b/.test(n) ? "Restauración" : undefined;
  const date = (key:string) => text.match(new RegExp("\\b"+key+"(?: el| de)?\\s+(\\d{4}-\\d{2}-\\d{2})","i"))?.[1] || "";
  return {name, clientId: unique, projectKind: n.includes("produccion propia") ? "own" : "commission",
    ...(/\bwhats?app?\b/.test(n) ? {saleMethod: "whatsapp" as const} : /\bcotizacion\b/.test(n) ? {saleMethod: "quote" as const} : {}),
    ...(/\bpublicidadp?\b/.test(n) ? {salesOrigin: "Publicidad" as const} : {}),
    ...(workType ? {workType} : {}), price: money ? Number(money[1]!.replace(",", ".")) : 0,
    startDate: date("inicio"), dueDate: date("entrega"), promisedDate: date("entrega"),
    notes: text};
}
export function duplicateVoiceProject(project: Pick<Project,"name"|"clientId">, projects: Pick<Project,"name"|"clientId">[]) {
  return projects.some(p => normalizeCommand(p.name) === normalizeCommand(project.name) && p.clientId === project.clientId);
}

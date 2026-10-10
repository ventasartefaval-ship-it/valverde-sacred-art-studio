import type { Project, ProductionStep, Expense, LaborEntry, WorkType } from "../types";
export type ProjectKind = "commission" | "own";
export interface SketchVersion {
  id: string;
  project_id: string;
  version: number;
  photo_id: string;
  client_id: string | null;
  approved_at: string | null;
  acceptance: "Documento firmado" | "WhatsApp" | "Correo electrónico" | null;
  evidence_document_id: string | null;
  evidence_photo_id: string | null;
  created_at: string;
}
export interface ArtworkStock {
  project_id: string;
  state: "Terminada" | "Disponible" | "Reservada" | "Vendida";
  cost_at_entry: number;
  buyer_id: string | null;
  sale_price: number | null;
  sold_at: string | null;
  updated_at: string;
}
export const projectHref = (id: string, tab = "general") =>
  `/proyectos?proyecto=${encodeURIComponent(id)}&pestana=${encodeURIComponent(tab)}`;
export function latestSketch(versions: SketchVersion[], id: string) {
  return versions.filter((v) => v.project_id === id).sort((a, b) => b.version - a.version)[0];
}
export function sketchApproved(p: Project, versions: SketchVersion[]) {
  if (p.sketchRequirement === "not_applicable") return !!p.sketchJustification?.trim();
  const s = latestSketch(versions, p.id);
  return !!(
    s?.approved_at &&
    s.client_id === p.clientId &&
    s.acceptance &&
    (s.evidence_document_id || s.evidence_photo_id)
  );
}
export function needsSketchApproval(p: Project, versions: SketchVersion[]) {
  return p.sketchRequirement === "required" && !sketchApproved(p, versions);
}
export const QUALITY_CHECKS: Record<WorkType, string[]> = {
  Escultura: [
    "Medidas y materiales revisados",
    "Refuerzo estructural con resina y fibra",
    "Uniones, rebabas y poros revisados",
    "Resane y lijado antes de pintar",
    "Acabados verificados",
    "Control de calidad antes de entregar",
  ],
  "Óleo sobre lienzo o tabla": [
    "Soporte y medidas revisados",
    "Secado verificado antes de barnizar",
    "Barnizado y acabados verificados",
    "Control de calidad antes de entregar",
  ],
  Mural: [
    "Superficie y medidas revisadas",
    "Materiales adecuados al espacio",
    "Acabados y protección verificados",
    "Control de calidad antes de entregar",
  ],
  Vitral: [
    "Medidas y materiales revisados",
    "Uniones y montaje verificados",
    "Control de calidad antes de entregar",
  ],
  "Paneles de vidrio": [
    "Medidas y materiales revisados",
    "Montaje y seguridad verificados",
    "Control de calidad antes de entregar",
  ],
  Restauración: [
    "Diagnóstico y materiales revisados",
    "Tratamiento y acabados documentados",
    "Control de calidad antes de entregar",
  ],
  Otro: [
    "Medidas y materiales revisados",
    "Acabados verificados",
    "Control de calidad antes de entregar",
  ],
};
export function pendingQuality(p: Project) {
  return QUALITY_CHECKS[p.workType].filter((label) => !p.qualityChecks?.includes(label));
}
export function orderCost(id: string, expenses: Expense[], labor: LaborEntry[]) {
  return [...expenses, ...labor]
    .filter((c) => c.productionStepId === id)
    .reduce((sum, c) => sum + c.amount, 0);
}
export function productionAlerts(
  projects: Project[],
  steps: ProductionStep[],
  versions: SketchVersion[],
  today: string,
  approvalsAvailable = true,
) {
  const horizon = new Date(`${today}T12:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + 7);
  const limit = horizon.toISOString().slice(0, 10);
  return projects.flatMap((p) => {
    if (p.status === "Entregado") return [];
    const messages: string[] = [];
    const red = approvalsAvailable && needsSketchApproval(p, versions);
    if (red) messages.push("ATENCIÓN: BOCETO SIN APROBAR");
    const overdue = steps.filter(
      (s) =>
        s.projectId === p.id && s.status !== "Terminada" && s.plannedDate && s.plannedDate < today,
    );
    if (overdue.length) messages.push(`${overdue.length} órdenes atrasadas`);
    if (p.dueDate && p.dueDate <= limit)
      messages.push(p.dueDate < today ? "Entrega vencida" : "Entrega en los próximos 7 días");
    if (p.status === "Listo para entrega" && p.projectKind && pendingQuality(p).length)
      messages.push("Controles obligatorios pendientes");
    return messages.length ? [{ project: p, messages, red }] : [];
  });
}
/** Future voice actions are proposals only. No persistence occurs in this module. */
export interface ProjectChangeProposal {
  id: string;
  operation: "create" | "update";
  projectId?: string;
  changes: Partial<Project>;
  summary: string;
  requiresConfirmation: true;
}
export function confirmProjectProposal(proposal: ProjectChangeProposal, confirmedId: string) {
  if (proposal.id !== confirmedId || !proposal.requiresConfirmation)
    throw new Error("Confirme los cambios del proyecto antes de guardarlos.");
  return structuredClone(proposal.changes);
}

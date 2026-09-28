import type { Client, Project } from "./types";
import { projectBalance, projectCollected } from "./store";

/** Proyección de solo lectura: reutiliza los saldos del módulo Proyectos. */
export function clientReceivables(projects: Project[], clients: Client[]) {
  const groups = new Map<
    string,
    {
      id: string;
      name: string;
      code: string;
      projects: Project[];
      sold: number;
      collected: number;
      pending: number;
    }
  >();
  for (const p of projects) {
    const client = clients.find((c) => c.id === p.clientId);
    const id = client?.id ?? (p.clientId || "unassigned");
    const row = groups.get(id) ?? {
      id,
      name: client?.name ?? "Sin cliente identificado",
      code: client?.code ?? "",
      projects: [],
      sold: 0,
      collected: 0,
      pending: 0,
    };
    row.projects.push(p);
    row.sold += Math.round(p.price * 100);
    row.collected += Math.round(projectCollected(p) * 100);
    row.pending += Math.round(projectBalance(p) * 100);
    groups.set(id, row);
  }
  const rows = Array.from(groups.values())
    .map((r) => ({
      ...r,
      sold: r.sold / 100,
      collected: r.collected / 100,
      pending: r.pending / 100,
    }))
    .sort((a, b) => b.pending - a.pending);
  return { rows, total: rows.reduce((sum, r) => sum + Math.round(r.pending * 100), 0) / 100 };
}

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useStore } from "@/lib/store";
import { useProjectManagement } from "@/lib/projects/use-project-management";
import { productionAlerts } from "@/lib/projects/model";
import { todayISO } from "@/lib/format";
import { loadArchive } from "@/lib/documents/repo";
import { projectDocumentGroups } from "@/lib/documents/project-links";
export function ProductionAlerts() {
  const { projects, productionSteps, userEmail } = useStore();
  const management = useProjectManagement();
  const [archive, setArchive] = useState<Awaited<ReturnType<typeof loadArchive>> | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void loadArchive()
        .then((d) => {
          if (active) {
            setArchive(d);
            setError("");
          }
        })
        .catch(() => {
          if (active) {
            setArchive(null);
            setError("No se pudo comprobar la documentación crítica.");
          }
        });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [userEmail]);
  const alerts = productionAlerts(
    projects,
    productionSteps,
    management.sketches,
    todayISO(),
    !!management.data,
  );
  for (const p of projects.filter((p) => p.status !== "Entregado")) {
    const missing = archive
      ? (p.criticalDocuments ?? []).filter(
          (type) =>
            !projectDocumentGroups(
              archive.documents,
              archive.dossiers,
              p.id,
              p.clientId,
            ).project.some((d) => d.document_type === type && d.path),
        )
      : [];
    const mandatory = productionSteps.filter(
      (s) => s.projectId === p.id && s.mandatory && s.status !== "Terminada",
    );
    const extra = [
      ...(missing.length ? [`Documentación crítica: ${missing.join(", ")}`] : []),
      ...(mandatory.length && p.status === "Listo para entrega"
        ? [`${mandatory.length} etapas obligatorias pendientes`]
        : []),
    ];
    if (extra.length) {
      const existing = alerts.find((a) => a.project.id === p.id);
      if (existing) existing.messages.push(...extra);
      else alerts.push({ project: p, red: false, messages: extra });
    }
  }
  return (
    <section className="my-5 space-y-3" aria-label="Alertas de producción">
      <h2 className="font-display text-xl">Alertas de producción</h2>
      {(management.error || error) && (
        <p className="text-sm text-destructive" role="alert">
          {management.error?.message || error}
        </p>
      )}
      {alerts.map((a) => (
        <Link
          key={a.project.id}
          to="/proyectos"
          search={{ proyecto: a.project.id, pestana: a.red ? "approvals" : "production" }}
          className={`block rounded border p-3 ${a.red ? "border-red-600 bg-red-50 text-red-800" : "border-border"}`}
        >
          <strong>{a.project.name}</strong>
          <ul className="mt-1 list-inside list-disc text-sm">
            {a.messages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Link>
      ))}
      {!alerts.length && !management.isPending && !management.error && !error && (
        <p className="text-sm text-muted-foreground">
          Sin alertas de producción en los registros consultados.
        </p>
      )}
    </section>
  );
}

import { Button } from "@/components/ui/button";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  taskAlerts,
  taskSummary,
  type TaskStatus,
  type TaskPriority,
} from "@/lib/notes-tasks";
import type { Note, NoteDraft } from "@/lib/notes";
import { useStore } from "@/lib/store";

export function TaskOverview({ notes, today }: { notes: Note[]; today: string }) {
  const summary = taskSummary(notes);
  const alerts = taskAlerts(notes, today);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="Seguimiento de tareas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Tus tareas</h2>
        <span className="text-sm text-muted-foreground">
          {summary.completado} de {summary.total} terminadas · {summary.percent}%
        </span>
      </div>
      <progress className="h-2 w-full accent-primary" max={100} value={summary.percent} aria-label="Avance de tareas" />
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <strong className="block text-xl">{summary.pendiente}</strong>Pendientes
        </div>
        <div>
          <strong className="block text-xl">{summary.enProceso}</strong>En proceso
        </div>
        <div>
          <strong className="block text-xl">{summary.completado}</strong>Terminadas
        </div>
      </div>
      {(alerts.overdue.length > 0 || alerts.today.length > 0) && (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          Tienes {alerts.overdue.length} {alerts.overdue.length === 1 ? "tarea vencida" : "tareas vencidas"} y{" "}
          {alerts.today.length} para hoy. Usa los filtros para revisarlas.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Avisos en esta pantalla. Las fechas usan la hora de Ecuador. No se envían correos ni avisos con la aplicación
        cerrada.
      </p>
    </section>
  );
}

export function TaskFields({
  draft,
  onChange,
  available,
}: {
  draft: NoteDraft;
  onChange: (draft: NoteDraft) => void;
  available: boolean;
}) {
  const { projects, clients } = useStore();
  const selectClass = "h-11 w-full min-w-0 rounded border bg-background px-3 text-base disabled:opacity-50";
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-lg border p-3" disabled={!available}>
      <legend className="px-1 text-sm font-medium">Seguimiento</legend>
      {!available && (
        <p role="status" className="text-sm text-muted-foreground">
          El seguimiento ampliado está pendiente de activar. Puedes seguir guardando el texto y la fecha de tus
          pendientes.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm">
          Estado
          <select
            className={selectClass}
            value={draft.status ?? (draft.completed ? "Completado" : "Pendiente")}
            onChange={(e) =>
              onChange({ ...draft, status: e.target.value as TaskStatus, completed: e.target.value === "Completado" })
            }
          >
            {TASK_STATUSES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          Prioridad
          <select
            className={selectClass}
            value={draft.priority ?? "Media"}
            onChange={(e) => onChange({ ...draft, priority: e.target.value as TaskPriority })}
          >
            {TASK_PRIORITIES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="grid min-w-0 gap-1 text-sm">
        Proyecto (opcional)
        <select
          className={selectClass}
          value={draft.project_id ?? ""}
          onChange={(e) => onChange({ ...draft, project_id: e.target.value || null })}
        >
          <option value="">Sin proyecto</option>
          {draft.project_id && !projects.some((p) => p.id === draft.project_id) && (
            <option value={draft.project_id}>Proyecto vinculado (no disponible)</option>
          )}
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        Cliente (opcional)
        <select
          className={selectClass}
          value={draft.client_id ?? ""}
          onChange={(e) => onChange({ ...draft, client_id: e.target.value || null })}
        >
          <option value="">Sin cliente</option>
          {draft.client_id && !clients.some((c) => c.id === draft.client_id) && (
            <option value={draft.client_id}>Cliente vinculado (no disponible)</option>
          )}
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}

export function NotionConnectionNotice() {
  return (
    <details className="space-y-2 rounded-xl border bg-card p-4" aria-label="Conexión con Notion">
      <summary className="cursor-pointer text-sm font-medium">Notion · Pendientes y lluvia de ideas</summary>
      <p className="mt-3 text-sm text-muted-foreground">
        Abre un pendiente o una lluvia de ideas y usa su botón de Notion. Su panel comprueba el destino privado y la
        autorización antes de enviarlo. Puedes guardar tus notas sin usar Notion.
      </p>
      <p className="text-xs text-muted-foreground">
        Las notas no se copian en masa. Las fotos y los archivos siguen privados en Valverde.
      </p>
      <Button asChild variant="outline" size="sm">
        <a href="https://lovable.dev/dashboard?connectors" target="_blank" rel="noopener noreferrer">
          Revisar conexión Notion
        </a>
      </Button>
    </details>
  );
}

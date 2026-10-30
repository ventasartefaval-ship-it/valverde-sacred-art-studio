// Pure task rules for Notas y pendientes. No AI, no network.
export const TASK_STATUSES = ["Pendiente", "En proceso", "Completado"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_PRIORITIES = ["Alta", "Media", "Baja"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const DUE_FILTERS = ["Hoy", "Vencidas", "Próximas", "Sin fecha"] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];

type TaskLike = { kind: string; status?: TaskStatus | null; completed?: boolean; due_date: string | null; deleted_at?: string | null; archived?: boolean };
export const taskStatus = (t: Pick<TaskLike, "status" | "completed">): TaskStatus =>
  t.status ?? (t.completed ? "Completado" : "Pendiente");

/** Calendar date (YYYY-MM-DD) in America/Guayaquil, regardless of device timezone. */
export function guayaquilToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export const isOpenTask = (t: TaskLike) =>
  t.kind === "Pendiente" && taskStatus(t) !== "Completado" && !t.deleted_at && !t.archived;

/** Which date bucket an open task falls in; null for notes and completed tasks. */
export function dueBucket(t: TaskLike, today: string): DueFilter | null {
  if (!isOpenTask(t)) return null;
  if (!t.due_date) return "Sin fecha";
  if (t.due_date < today) return "Vencidas";
  if (t.due_date === today) return "Hoy";
  return "Próximas";
}

export function taskSummary(tasks: TaskLike[]) {
  const live = tasks.filter((t) => t.kind === "Pendiente" && !t.deleted_at && !t.archived);
  const count = (s: TaskStatus) => live.filter((t) => taskStatus(t) === s).length;
  const done = count("Completado");
  return {
    total: live.length,
    pendiente: count("Pendiente"),
    enProceso: count("En proceso"),
    completado: done,
    percent: live.length ? Math.round((done / live.length) * 100) : 0,
  };
}

/** In-app alerts only (shown while the app is open). */
export function taskAlerts<T extends TaskLike>(tasks: T[], today: string) {
  return {
    overdue: tasks.filter((t) => dueBucket(t, today) === "Vencidas"),
    today: tasks.filter((t) => dueBucket(t, today) === "Hoy"),
  };
}

export const statusFromCompleted = (completed: boolean): TaskStatus =>
  completed ? "Completado" : "Pendiente";

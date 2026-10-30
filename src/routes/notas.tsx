import { ChevronDown, FileText } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { VoiceInput } from "@/components/valverde/VoiceInput";
import { NoteAttachments } from "@/components/notes/NoteAttachments";
import { NoteNotionSync } from "@/components/notes/NoteNotionSync";
import { TaskOverview, TaskFields, NotionConnectionNotice } from "@/components/notes/NoteTaskTracking";
import { DUE_FILTERS, dueBucket, guayaquilToday, taskStatus } from "@/lib/notes-tasks";
import { noteTitle } from "@/lib/valverde/note-command";
import { useStore } from "@/lib/store";
import {
  blankNote,
  loadNotes,
  saveNote,
  setNoteTrashed,
  isTaskTrackingAvailable,
  type Note,
  type NoteDraft,
} from "@/lib/notes";
export const Route = createFileRoute("/notas")({
  head: () => ({
    meta: [
      { title: "Notas y pendientes · Valverde Sacrum Manager" },
      {
        name: "description",
        content: "Apuntes y pendientes privados del taller, con fotos, documentos y papelera recuperable.",
      },
      { property: "og:title", content: "Notas y pendientes · Valverde Sacrum Manager" },
      { property: "og:description", content: "Páginas privadas de notas y tareas del taller Valverde." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});
function Page() {
  const { authed, userEmail } = useStore();
  return (
    <AppShell title="Notas y pendientes" subtitle="Apuntes y tareas del día a día">
      {authed && <Workspace key={userEmail} />}
    </AppShell>
  );
}
function Workspace() {
  const { projects, clients } = useStore();
  const [trackingAvailable, setTrackingAvailable] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [dueFilter, setDueFilter] = useState("");
  const [today, setToday] = useState(guayaquilToday);
  const [notes, setNotes] = useState<Note[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("Activas");
  const [draft, setDraft] = useState<NoteDraft | null>(null),
    [previous, setPrevious] = useState<Note>();
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);
  const [openedNote, setOpenedNote] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setNotes(await loadNotes());
      setTrackingAvailable(isTaskTrackingAvailable());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
    const changed = () => {
      void reload();
    };
    window.addEventListener("valverde-notes-changed", changed);
    return () => window.removeEventListener("valverde-notes-changed", changed);
  }, [reload]);
  useEffect(() => {
    const updateDate = () => setToday(guayaquilToday());
    const timer = window.setInterval(updateDate, 60_000);
    document.addEventListener("visibilitychange", updateDate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", updateDate);
    };
  }, []);
  async function persist(value: NoteDraft, old?: Note) {
    setBusy(true);
    try {
      await saveNote(value, old);
      setDraft(null);
      toast.success("Guardado");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft && !dictating && !busy) void persist(draft, previous);
  }
  async function moveToTrash(note: Note, trashed: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await setNoteTrashed(note, trashed);
      setDeleteTarget(null);
      toast.success(trashed ? "Nota enviada a la papelera" : "Nota restaurada");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const filtered = notes.filter(
    (n) =>
      (filter === "Papelera" ? !!n.deleted_at : !n.deleted_at) &&
      (filter === "Papelera" || (filter === "Archivadas" ? n.archived : !n.archived)) &&
      (filter !== "Pendientes" || (n.kind === "Pendiente" && !n.completed)) &&
      (filter !== "Completadas" || (n.kind === "Pendiente" && n.completed)) &&
      (filter !== "En proceso" || (n.kind === "Pendiente" && taskStatus(n) === "En proceso")) &&
      (filter !== "Notas" || n.kind === "Nota") &&
      (filter !== "Lluvia de ideas" || n.kind === "Lluvia de ideas") &&
      (!dueFilter || dueBucket(n, today) === dueFilter) &&
      `${n.title} ${n.content} ${projects.find((p) => p.id === n.project_id)?.name ?? ""} ${clients.find((c) => c.id === n.client_id)?.name ?? ""}`
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase()),
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy}
          onClick={() => {
            setPrevious(undefined);
            setDraft(blankNote());
          }}
        >
          Nueva nota o pendiente
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setPrevious(undefined);
            setDraft({ ...blankNote(), kind: "Lluvia de ideas" });
          }}
        >
          Lluvia de ideas
        </Button>
        <Button variant="outline" disabled={busy || loading} onClick={() => void reload()}>
          Actualizar
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Las notas se guardan en tu cuenta y puedes consultarlas desde el celular. Puedes dictar al crear o editar una
        nota y revisar el texto antes de guardar. Las notas eliminadas se recuperan en Papelera.
      </p>
      {!loading && !error && <TaskOverview notes={notes} today={today} />}
      <NotionConnectionNotice />
      <div className="flex flex-wrap gap-3">
        <Input
          className="sm:max-w-sm"
          placeholder="Buscar en mis notas"
          aria-label="Buscar notas"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="h-10 rounded border bg-background px-3"
          aria-label="Filtrar notas"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setDueFilter("");
          }}
        >
          {[
            "Activas",
            "Notas",
            "Lluvia de ideas",
            "Pendientes",
            "En proceso",
            "Completadas",
            "Archivadas",
            "Papelera",
          ].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          className="h-10 max-w-full rounded border bg-background px-3"
          aria-label="Filtrar por fecha"
          value={dueFilter}
          onChange={(e) => setDueFilter(e.target.value)}
        >
          <option value="">Todas las fechas</option>
          {DUE_FILTERS.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </div>
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : loading ? (
        <p>Cargando notas…</p>
      ) : !filtered.length ? (
        <p className="rounded border p-8 text-muted-foreground">
          No hay notas en esta vista. Puedes crear un apunte o un pendiente.
        </p>
      ) : (
        <div className="space-y-3" aria-label="Páginas de notas">
          {filtered.map((n) => (
            <section key={n.id} className="min-w-0 overflow-hidden rounded-xl border bg-card">
              <Button
                type="button"
                variant="ghost"
                className="flex h-auto w-full min-w-0 items-start justify-between gap-3 whitespace-normal p-4 text-left hover:bg-muted/40"
                aria-label={`${openedNote === n.id ? "Cerrar" : "Abrir"} nota: ${n.title}`}
                aria-expanded={openedNote === n.id}
                onClick={() => setOpenedNote(openedNote === n.id ? null : n.id)}
              >
                <FileText className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{n.title}</span>
                  <span className="mt-1 line-clamp-2 break-words text-sm font-normal text-muted-foreground">
                    {n.content}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {n.kind} ·{" "}
                    {n.deleted_at
                      ? "En papelera"
                      : n.archived
                        ? "Archivada"
                        : n.completed
                          ? "Completado"
                          : n.kind === "Pendiente"
                            ? taskStatus(n)
                            : "Activa"}
                    {n.kind === "Pendiente" ? ` · Prioridad ${n.priority ?? "Media"}` : ""}
                    {n.due_date ? ` · ${n.due_date.split("-").reverse().join("/")}` : ""}
                  </span>
                </span>
                <ChevronDown
                  className={`mt-0.5 size-4 shrink-0 transition-transform ${openedNote === n.id ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </Button>
              {openedNote === n.id && (
                <article className="space-y-4 border-t p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {n.kind}
                      {n.completed ? " · Completado" : ""}
                      {n.archived ? " · Archivada" : ""}
                      {n.deleted_at ? " · En papelera" : ""}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(n.updated_at).toLocaleDateString("es-EC")}
                    </span>
                  </div>
                  <h2 className={`break-words text-lg ${n.completed ? "line-through text-muted-foreground" : ""}`}>
                    {n.title}
                  </h2>
                  <p className="whitespace-pre-wrap break-words text-sm">{n.content}</p>
                  {n.project_id && (
                    <p className="break-words text-sm">
                      Proyecto:{" "}
                      {projects.find((p) => p.id === n.project_id)?.name ?? "Proyecto vinculado (no disponible)"}
                    </p>
                  )}
                  {n.client_id && (
                    <p className="break-words text-sm">
                      Cliente: {clients.find((c) => c.id === n.client_id)?.name ?? "Cliente vinculado (no disponible)"}
                    </p>
                  )}
                  {n.due_date && <p className="text-sm">Fecha prevista: {n.due_date.split("-").reverse().join("/")}</p>}
                  <NoteAttachments key={n.id} noteId={n.id} readOnly={!!n.deleted_at} />
                  {(n.kind === "Pendiente" || n.kind === "Lluvia de ideas") && !n.deleted_at && !n.archived && (
                    <NoteNotionSync note={n} reload={reload} />
                  )}
                  <div className="flex flex-wrap gap-2">
                    {n.deleted_at ? (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void moveToTrash(n, false)}>
                        Restaurar nota
                      </Button>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setPrevious(n);
                            setDraft(n);
                          }}
                        >
                          Editar
                        </Button>
                        {n.kind === "Pendiente" && !n.archived && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void persist(
                                { ...n, completed: !n.completed, status: n.completed ? "Pendiente" : "Completado" },
                                n,
                              )
                            }
                          >
                            {n.completed ? "Reabrir pendiente" : "Marcar completado"}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void persist({ ...n, archived: !n.archived }, n)}
                        >
                          {n.archived ? "Restaurar" : "Archivar"}
                        </Button>
                        <Button size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteTarget(n)}>
                          Eliminar nota
                        </Button>
                      </>
                    )}
                  </div>
                </article>
              )}
            </section>
          ))}
        </div>
      )}
      <Dialog
        open={!!draft}
        onOpenChange={(open) => {
          if (!open && !busy) setDraft(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogTitle>
            {previous ? "Editar" : "Crear"} {draft?.kind === "Lluvia de ideas" ? "lluvia de ideas" : "nota o pendiente"}
          </DialogTitle>
          <DialogDescription>Guarda ideas, recordatorios y tareas personales.</DialogDescription>
          {draft && (
            <form onSubmit={submit} className="space-y-4">
              <label className="grid gap-2">
                Tipo
                <select
                  className="h-10 rounded border bg-background px-3"
                  value={draft.kind}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      kind: e.target.value as NoteDraft["kind"],
                      completed: false,
                      status: "Pendiente",
                      due_date: null,
                    })
                  }
                >
                  <option>Nota</option>
                  <option>Pendiente</option>
                  <option>Lluvia de ideas</option>
                </select>
              </label>
              {draft.kind === "Lluvia de ideas" && (
                <p className="text-sm text-muted-foreground">
                  Se me ocurre… Guarda propuestas de obras, campañas o exposiciones.
                </p>
              )}
              <label className="grid gap-2">
                Título
                <Input
                  required
                  autoFocus
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                />
              </label>
              <label className="grid gap-2">
                Contenido
                <textarea
                  className="min-h-40 rounded border bg-background p-3 text-base"
                  placeholder={draft.kind === "Lluvia de ideas" ? "Se me ocurre…" : undefined}
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                />
              </label>
              <div className="space-y-2">
                <VoiceInput
                  disabled={busy}
                  label="Dictar contenido de la nota"
                  onListeningChange={setDictating}
                  onText={(text) =>
                    setDraft((current) => {
                      if (!current) return current;
                      const content = `${current.content}${current.content.trim() ? " " : ""}${text}`;
                      return { ...current, content, title: current.title || noteTitle(content) };
                    })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  El audio se convierte en texto. Revisa y pulsa Guardar; no se guarda una grabación. También puedes
                  usar el micrófono del teclado de tu celular.
                </p>
              </div>
              {previous ? (
                <NoteAttachments key={previous.id} noteId={previous.id} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  Guarda primero la nota. Después ábrela para adjuntar fotos o archivos.
                </p>
              )}
              {draft.kind === "Pendiente" && (
                <TaskFields draft={draft} onChange={setDraft} available={trackingAvailable} />
              )}
              {draft.kind === "Pendiente" && (
                <label className="grid gap-2">
                  Fecha prevista (opcional)
                  <Input
                    type="date"
                    value={draft.due_date || ""}
                    onChange={(e) => setDraft({ ...draft, due_date: e.target.value || null })}
                  />
                </label>
              )}
              <div className="flex gap-2">
                <Button type="submit" disabled={busy || dictating}>
                  {busy ? "Guardando…" : "Guardar"}
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>
                  Cancelar
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>¿Eliminar esta nota?</AlertDialogTitle>
          <AlertDialogDescription>
            «{deleteTarget?.title}» irá a la papelera. Podrás recuperarla desde el filtro Papelera; no se borrará
            permanentemente.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                if (deleteTarget) void moveToTrash(deleteTarget, true);
              }}
            >
              {busy ? "Guardando…" : "Sí, enviar a la papelera"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

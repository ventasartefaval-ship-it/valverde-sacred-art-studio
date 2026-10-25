import { RecordTable } from "@/components/RecordTable";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useStore } from "@/lib/store";
import {
  blankNote,
  loadNotes,
  moveNoteToTrash,
  restoreNote,
  saveNote,
  type Note,
  type NoteDraft,
} from "@/lib/notes";
export const Route = createFileRoute("/notas")({
  head: () => ({ meta: [{ title: "Notas y pendientes · Valverde Sacrum Manager" }] }),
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
  const [notes, setNotes] = useState<Note[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("Activas"),
    [deleteCandidate, setDeleteCandidate] = useState<Note | null>(null);
  const [draft, setDraft] = useState<NoteDraft | null>(null),
    [previous, setPrevious] = useState<Note>();
  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setNotes(await loadNotes(filter === "Papelera"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filter]);
  useEffect(() => {
    void reload();
  }, [reload]);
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
  async function trashNote() {
    if (!deleteCandidate) return;
    setBusy(true);
    try {
      await moveNoteToTrash(deleteCandidate);
      setDeleteCandidate(null);
      toast.success("Nota movida a la papelera. Puedes restaurarla si fue un error.");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function recoverNote(note: Note) {
    setBusy(true);
    try {
      await restoreNote(note);
      toast.success("Nota restaurada");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft) void persist(draft, previous);
  }
  const filtered = notes.filter(
    (n) =>
      (filter === "Papelera" ||
        (filter === "Archivadas" ? n.archived : !n.archived)) &&
      (filter !== "Pendientes" || (n.kind === "Pendiente" && !n.completed)) &&
      (filter !== "Completadas" || (n.kind === "Pendiente" && n.completed)) &&
      (filter !== "Notas" || n.kind === "Nota") &&
      `${n.title} ${n.content}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {filter !== "Papelera" && (
          <Button
            disabled={busy}
            onClick={() => {
              setPrevious(undefined);
              setDraft(blankNote());
            }}
          >
            Nueva nota o pendiente
          </Button>
        )}
        <Button variant="outline" disabled={busy || loading} onClick={() => void reload()}>
          Actualizar
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Las notas se guardan en tu cuenta y puedes consultarlas desde el celular. Las fechas
        organizan los pendientes; no envían notificaciones. Al eliminar, la nota va a la papelera
        y puedes restaurarla.
      </p>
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
          onChange={(e) => setFilter(e.target.value)}
        >
          {["Activas", "Notas", "Pendientes", "Completadas", "Archivadas", "Papelera"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      {filter === "Papelera" && (
        <p className="text-sm text-muted-foreground">
          Las notas aquí no se han borrado definitivamente. Usa «Restaurar» para recuperarlas.
        </p>
      )}
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : loading ? (
        <p>Cargando notas…</p>
      ) : !filtered.length ? (
        <p className="rounded border p-8 text-muted-foreground">
          {filter === "Papelera"
            ? "La papelera está vacía."
            : "No hay notas en esta vista. Puedes crear un apunte o un pendiente."}
        </p>
      ) : (
        <RecordTable
          label={filter === "Papelera" ? "Papelera de notas" : "Notas y pendientes"}
          rows={filtered}
          rowKey={(n) => n.id}
          columns={[
            { title: "Título", value: (n) => n.title },
            { title: "Tipo", value: (n) => n.kind },
            {
              title: "Estado",
              value: (n) =>
                filter === "Papelera"
                  ? "En papelera"
                  : n.archived
                    ? "Archivada"
                    : n.completed
                      ? "Completado"
                      : n.kind === "Pendiente"
                        ? "Pendiente"
                        : "Activa",
            },
            { title: "Fecha prevista", value: (n) => n.due_date || "Sin fecha" },
          ]}
          renderDetails={(n) => (
            <article key={n.id} className="space-y-3 rounded border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {n.kind}
                  {n.completed ? " · Completado" : ""}
                  {n.archived ? " · Archivada" : ""}
                  {filter === "Papelera" ? " · En papelera" : ""}
                </span>
                <span className="text-xs text-muted-foreground">
                  {new Date(n.updated_at).toLocaleDateString("es-EC")}
                </span>
              </div>
              <h2
                className={`break-words text-lg ${n.completed ? "line-through text-muted-foreground" : ""}`}
              >
                {n.title}
              </h2>
              <p className="whitespace-pre-wrap break-words text-sm">{n.content}</p>
              {n.due_date && (
                <p className="text-sm">
                  Fecha prevista: {n.due_date.split("-").reverse().join("/")}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {filter === "Papelera" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void recoverNote(n)}
                  >
                    Restaurar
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
                        onClick={() => void persist({ ...n, completed: !n.completed }, n)}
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
                      {n.archived ? "Restaurar archivo" : "Archivar"}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => setDeleteCandidate(n)}
                    >
                      Eliminar
                    </Button>
                  </>
                )}
              </div>
            </article>
          )}
        />
      )}
      <AlertDialog
        open={!!deleteCandidate}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleteCandidate(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Mover esta nota a la papelera?</AlertDialogTitle>
            <AlertDialogDescription>
              «{deleteCandidate?.title}» dejará de aparecer en tus notas activas, pero no se
              borrará definitivamente. Podrás recuperarla desde la papelera.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void trashNote();
              }}
            >
              {busy ? "Moviendo…" : "Mover a la papelera"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={!!draft}
        onOpenChange={(open) => {
          if (!open && !busy) setDraft(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogTitle>{previous ? "Editar" : "Crear"} nota o pendiente</DialogTitle>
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
                      due_date: null,
                    })
                  }
                >
                  <option>Nota</option>
                  <option>Pendiente</option>
                </select>
              </label>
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
                  className="min-h-40 rounded border bg-background p-3"
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                />
              </label>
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
                <Button type="submit" disabled={busy}>
                  {busy ? "Guardando…" : "Guardar"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDraft(null)}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

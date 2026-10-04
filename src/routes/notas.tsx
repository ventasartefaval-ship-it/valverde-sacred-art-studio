import { RecordTable } from "@/components/RecordTable";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { blankNote, loadNotes, saveNote, type Note, type NoteDraft } from "@/lib/notes";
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
    [filter, setFilter] = useState("Activas");
  const [draft, setDraft] = useState<NoteDraft | null>(null),
    [previous, setPrevious] = useState<Note>();
  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setNotes(await loadNotes());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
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
  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft) void persist(draft, previous);
  }
  const filtered = notes.filter(
    (n) =>
      (filter === "Archivadas" ? n.archived : !n.archived) &&
      (filter !== "Pendientes" || (n.kind === "Pendiente" && !n.completed)) &&
      (filter !== "Completadas" || (n.kind === "Pendiente" && n.completed)) &&
      (filter !== "Notas" || n.kind === "Nota") &&
      `${n.title} ${n.content}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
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
        <Button variant="outline" disabled={busy || loading} onClick={() => void reload()}>
          Actualizar
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Las notas se guardan en tu cuenta y puedes consultarlas desde el celular. Las fechas
        organizan los pendientes; no envían notificaciones.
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
          {["Activas", "Notas", "Pendientes", "Completadas", "Archivadas"].map((v) => (
            <option key={v}>{v}</option>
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
        <RecordTable
          label="Notas y pendientes"
          rows={filtered}
          rowKey={(n) => n.id}
          columns={[
            { title: "Título", value: (n) => n.title },
            { title: "Tipo", value: (n) => n.kind },
            {
              title: "Estado",
              value: (n) =>
                n.archived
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
                  {n.archived ? "Restaurar" : "Archivar"}
                </Button>
              </div>
            </article>
          )}
        />
      )}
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

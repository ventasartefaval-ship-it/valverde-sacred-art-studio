import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  KNOWLEDGE_CATEGORIES,
  emptyKnowledge,
  normalize,
  validateKnowledge,
  knowledgeToday,
  type KnowledgeDraft,
  type KnowledgeEntry,
  type KnowledgeCategory,
} from "@/lib/valverde/knowledge";
import { saveKnowledge, deleteKnowledge } from "@/lib/valverde/knowledge-repo";
import { useKnowledge } from "@/lib/valverde/use-knowledge";
import { useStore } from "@/lib/store";
import { longDate } from "@/lib/format";

export function KnowledgeWorkspace() {
  const { entries, loading, error, refresh } = useKnowledge();
  const { userEmail } = useStore();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState<KnowledgeDraft | null>(null);
  const [editing, setEditing] = useState<KnowledgeEntry | null>(null);
  const [deleting, setDeleting] = useState<KnowledgeEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const shown = entries.filter(
    (e) =>
      (!category || e.category === category) &&
      (!status || e.status === status) &&
      normalize(
        `${e.title} ${e.content} ${e.context} ${e.category} ${e.author} ${e.source} ${e.tags.join(" ")}`,
      ).includes(normalize(search)),
  );
  const disabled = busy || loading || !!error;
  const edit = (entry?: KnowledgeEntry) => {
    setEditing(entry ?? null);
    setDraft(
      entry
        ? {
            title: entry.title,
            content: entry.content,
            category: entry.category,
            context: entry.context,
            source: entry.source,
            author: entry.author,
            knowledge_date: entry.knowledge_date,
            tags: entry.tags,
            status: "Borrador",
          }
        : { ...emptyKnowledge, author: userEmail, knowledge_date: knowledgeToday() },
    );
    setActionError(null);
    setNotice("");
  };
  async function run(action: () => Promise<void>, message: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setActionError(null);
    setNotice("");
    try {
      await action();
      setNotice(message);
      await refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "No se pudo completar la operación.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const selectClass = "w-full rounded border bg-background p-2 text-sm";
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl">Administración del conocimiento</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Cree, revise y mantenga la memoria del taller. Solo las entradas validadas y completas
            están disponibles para Valverde IA.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => void refresh()}
            disabled={(disabled && !error) || busy}
          >
            Actualizar
          </Button>
          <Button onClick={() => edit()} disabled={disabled || !!draft}>
            Nuevo conocimiento
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[
          ["Total", entries.length],
          ["Validados", entries.filter((e) => e.status === "Validado").length],
          ["Borradores", entries.filter((e) => e.status === "Borrador").length],
        ].map(([label, count]) => (
          <div key={label} className="rounded-sm border p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl">{loading || error ? "—" : count}</p>
          </div>
        ))}
      </div>
      {loading && <p role="status">Cargando conocimiento…</p>}
      {error && (
        <div role="alert" className="rounded-sm border border-destructive/40 p-4">
          <p>{error}</p>
          <Button
            className="mt-3"
            variant="outline"
            onClick={() => void refresh()}
            disabled={busy || loading}
          >
            Reintentar
          </Button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {actionError && !deleting && (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      )}
      {draft && (
        <form
          className="space-y-4 rounded-sm border p-5"
          onSubmit={(e) => {
            e.preventDefault();
            const issue = validateKnowledge(draft);
            if (issue) {
              setActionError(issue);
              return;
            }
            void run(async () => {
              await saveKnowledge(draft, editing?.id, editing?.updated_at);
              setDraft(null);
              setEditing(null);
            }, "Conocimiento guardado.");
          }}
        >
          <h2 className="text-xl">{editing ? "Editar conocimiento" : "Nuevo conocimiento"}</h2>
          {editing && (
            <p className="text-sm text-muted-foreground">
              Las modificaciones se preparan como borrador. Seleccione «Validado» solo después de
              revisar el contenido y su fuente.
            </p>
          )}
          <fieldset disabled={busy || loading || !!error} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="knowledge-title">Título</Label>
              <Input
                id="knowledge-title"
                required
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="knowledge-category">Categoría</Label>
              <select
                id="knowledge-category"
                className={selectClass}
                value={draft.category}
                onChange={(e) =>
                  setDraft({ ...draft, category: e.target.value as KnowledgeCategory })
                }
              >
                {!KNOWLEDGE_CATEGORIES.includes(draft.category) && (
                  <option value={draft.category} disabled>
                    {draft.category} (seleccione una categoría vigente)
                  </option>
                )}
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="knowledge-content">Descripción / regla</Label>
              <Textarea
                id="knowledge-content"
                required
                rows={6}
                value={draft.content}
                onChange={(e) => setDraft({ ...draft, content: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="knowledge-source">Fuente</Label>
              <Input
                id="knowledge-source"
                required={draft.status === "Validado"}
                placeholder="Documento, referencia o experiencia documentada"
                value={draft.source}
                onChange={(e) => setDraft({ ...draft, source: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                Obligatoria para validar. Puede completarla después si guarda un borrador.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="knowledge-date">Fecha</Label>
                <Input
                  id="knowledge-date"
                  type="date"
                  required
                  value={draft.knowledge_date}
                  onChange={(e) => setDraft({ ...draft, knowledge_date: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="knowledge-author">Autor</Label>
                <Input
                  id="knowledge-author"
                  required
                  value={draft.author}
                  onChange={(e) => setDraft({ ...draft, author: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="knowledge-status">Estado de validación</Label>
              <select
                id="knowledge-status"
                className={selectClass}
                value={draft.status}
                onChange={(e) =>
                  setDraft({ ...draft, status: e.target.value as KnowledgeDraft["status"] })
                }
              >
                <option>Borrador</option>
                <option>Validado</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Validar confirma que usted revisó el contenido y su respaldo. Valverde IA no valida
                entradas automáticamente.
              </p>
            </div>
            <details className="rounded-sm border p-3">
              <summary className="cursor-pointer text-sm">Contexto y etiquetas (opcional)</summary>
              <div className="mt-3 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="knowledge-context">Contexto de aplicación y límites</Label>
                  <Textarea
                    id="knowledge-context"
                    value={draft.context}
                    onChange={(e) => setDraft({ ...draft, context: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="knowledge-tags">Etiquetas separadas por comas</Label>
                  <Input
                    id="knowledge-tags"
                    value={draft.tags.join(",")}
                    onChange={(e) => setDraft({ ...draft, tags: e.target.value.split(",") })}
                  />
                </div>
              </div>
            </details>
            <div className="flex gap-3">
              <Button type="submit">{busy ? "Guardando…" : "Guardar"}</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft(null);
                  setEditing(null);
                  setActionError(null);
                }}
              >
                Cancelar
              </Button>
            </div>
          </fieldset>
        </form>
      )}
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <div className="space-y-2">
          <Label htmlFor="knowledge-search">Buscar conocimiento</Label>
          <Input
            id="knowledge-search"
            placeholder="Título, descripción, autor, fuente…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="category-filter">Filtrar por categoría</Label>
          <select
            id="category-filter"
            className={selectClass}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Todas las categorías</option>
            {KNOWLEDGE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="status-filter">Filtrar por estado</Label>
          <select
            id="status-filter"
            className={selectClass}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Todos los estados</option>
            <option>Borrador</option>
            <option>Validado</option>
          </select>
        </div>
      </div>
      {!loading && !error && !shown.length && (
        <p className="rounded-sm border border-dashed p-6 text-muted-foreground">
          {entries.length
            ? "No hay entradas que coincidan con los filtros."
            : "Cerebro Valverde está vacío. Registre el primer conocimiento del taller."}
        </p>
      )}
      <div className="space-y-4">
        {shown.map((entry) => (
          <article
            key={entry.id}
            id={`entrada-${entry.id}`}
            className="space-y-3 rounded-sm border p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  {entry.category} · {entry.status}
                </p>
                <h2 className="break-words text-xl">{entry.title}</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => edit(entry)}
                  disabled={disabled || !!draft}
                >
                  Editar
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={disabled || !!draft}
                  onClick={() => {
                    const next = {
                      ...entry,
                      status:
                        entry.status === "Validado" ? ("Borrador" as const) : ("Validado" as const),
                    };
                    const issue = validateKnowledge(next);
                    if (issue) {
                      setActionError(`${issue} Use Editar para completar los datos.`);
                      return;
                    }
                    void run(
                      async () => {
                        await saveKnowledge(next, entry.id, entry.updated_at);
                      },
                      next.status === "Validado"
                        ? "Conocimiento validado. Valverde IA podrá consultarlo."
                        : "Validación retirada. Valverde IA ya no usará esta entrada en nuevas consultas.",
                    );
                  }}
                >
                  {entry.status === "Validado" ? "Retirar validación" : "Validar"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive"
                  disabled={disabled || !!draft}
                  onClick={() => {
                    setDeleting(entry);
                    setActionError(null);
                    setNotice("");
                  }}
                >
                  Eliminar
                </Button>
              </div>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm">{entry.content}</p>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div className="min-w-0 break-words">
                <dt className="text-muted-foreground">Fuente</dt>
                <dd>{entry.source || "Pendiente de documentar"}</dd>
              </div>
              <div className="min-w-0 break-words">
                <dt className="text-muted-foreground">Autor</dt>
                <dd>{entry.author || "Pendiente de registrar"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Fecha</dt>
                <dd>{longDate(entry.knowledge_date)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Última actualización</dt>
                <dd>{new Date(entry.updated_at).toLocaleString("es-EC")}</dd>
              </div>
            </dl>
            {entry.context && (
              <p className="whitespace-pre-wrap break-words text-sm">
                <strong>Contexto:</strong> {entry.context}
              </p>
            )}
            {!!entry.tags.filter(Boolean).length && (
              <p className="break-words text-xs text-muted-foreground">
                {entry.tags.filter(Boolean).join(" · ")}
              </p>
            )}
          </article>
        ))}
      </div>
      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setDeleting(null);
            setActionError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar conocimiento</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará «{deleting?.title}» de Cerebro Valverde y dejará de estar disponible para
              nuevas consultas de Valverde IA. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError && (
            <p role="alert" className="text-sm text-destructive">
              {actionError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                if (deleting)
                  void run(async () => {
                    await deleteKnowledge(deleting);
                    setDeleting(null);
                  }, "Conocimiento eliminado.");
              }}
            >
              {busy ? "Eliminando…" : "Eliminar definitivamente"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

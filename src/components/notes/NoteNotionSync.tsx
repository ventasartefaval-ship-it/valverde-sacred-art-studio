import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { getNotionTaskStatus, syncNotionTask } from "@/lib/notion-tasks.functions";
import type { Note } from "@/lib/notes";
import type { SyncResult } from "@/lib/notion-task-sync";

export function NoteNotionSync({ note, reload }: { note: Note; reload: () => Promise<void> }) {
  const status = useServerFn(getNotionTaskStatus),
    sync = useServerFn(syncNotionTask);
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Comprobando configuración privada…");
  const [result, setResult] = useState<SyncResult | null>(null);
  const [reviewVersion, setReviewVersion] = useState("");
  const [url, setUrl] = useState<string | null>(null),
    [last, setLast] = useState<string | null>(null);
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    setResult(null);
    setReviewVersion("");
    status({ data: { noteId: note.id } })
      .then((r) => {
        if (!active) return;
        setReady(r.ready);
        setMessage(r.message);
        setUrl(r.link?.url ?? null);
        setLast(r.link?.synced_at ?? null);
      })
      .catch(() => {
        if (active) setMessage("No se pudo confirmar la configuración de Notion. Tu nota sigue en Valverde.");
      });
    return () => {
      active = false;
    };
  }, [note.id, note.updated_at, status]);
  async function run(action?: "push" | "pull") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const version = note.updated_at;
      const r = await sync({
        data: {
          noteId: note.id,
          selected: true,
          ...(action && result?.remoteEdited
            ? { resolution: { action, localVersion: reviewVersion, remoteEdited: result.remoteEdited } }
            : {}),
        },
      });
      setReviewVersion(version);
      setResult(r);
      setMessage(r.message);
      if (r.url) setUrl(r.url);
      if (r.state === "synced") {
        setLast(r.syncedAt ?? null);
        await reload();
      }
    } catch {
      setMessage(
        "No se pudo confirmar la respuesta. Consulta otra vez: no se enviará una segunda creación si el resultado es incierto.",
      );
      setResult({ state: "error", message: "Respuesta no confirmada." });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const safeUrl = url && /^https:\/\/(?:www\.|app\.)?notion\.(?:so|com)\//.test(url) ? url : null;
  return (
    <section className="space-y-3 border-t pt-4" aria-label="Sincronizar apunte con Notion">
      <h3 className="text-sm font-medium">Notion</h3>
      <p className="text-xs text-muted-foreground">
        Solo este apunte: título, texto, tipo y nombres de proyecto y cliente; en pendientes también estado, prioridad y
        fecha. No se comparten fotos, documentos ni enlaces privados.
      </p>
      <p
        role={result?.state === "error" ? "alert" : "status"}
        className={
          result?.state === "error"
            ? "break-words text-sm text-destructive"
            : "break-words text-sm text-muted-foreground"
        }
      >
        {message}
      </p>
      {last && (
        <p className="text-xs text-muted-foreground">
          Última sincronización comprobada: {new Date(last).toLocaleString("es-EC")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!ready || busy} onClick={() => void run()}>
          {busy ? "Consultando…" : note.kind === "Lluvia de ideas" ? "Enviar idea a Notion" : "Sincronizar esta tarea"}
        </Button>
        {safeUrl && (
          <Button asChild size="sm" variant="ghost">
            <a href={safeUrl} target="_blank" rel="noopener noreferrer">
              Abrir en Notion
            </a>
          </Button>
        )}
      </div>
      {(result?.state === "review" || result?.state === "conflict") && result.remote && (
        <div className="space-y-3 border-l-2 pl-3">
          <h4 className="text-sm font-medium">Versión de Notion · pendiente de tu decisión</h4>
          <p className="break-words font-medium">{result.remote.title}</p>
          <p className="whitespace-pre-wrap break-words text-sm">{result.remote.content}</p>
          <p className="text-xs">
            {result.remote.kind === "Lluvia de ideas"
              ? "Lluvia de ideas"
              : `${result.remote.status} · ${result.remote.priority} · ${result.remote.due_date ?? "Sin fecha"}`}
          </p>
          <p className="break-words text-xs">
            Proyecto: {result.remote.project_name || "Sin proyecto"} · Cliente:{" "}
            {result.remote.client_name || "Sin cliente"}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run("pull")}>
              Aplicar cambios de Notion
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run("push")}>
              Conservar versión de Valverde
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setResult(null)}>
              Decidir después
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

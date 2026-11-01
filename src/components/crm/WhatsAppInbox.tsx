import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, RefreshCw, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { decodeCatalogReply } from "@/lib/crm/catalog-model";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  inboxApi,
  type InboxApi,
  type InboxConversation,
  type InboxDetail,
} from "@/lib/crm/inbox-repo";
const time = (value: string) =>
  new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
const labels: Record<string, string> = {
  draft: "Preparada para revisar",
  sending: "Comprobando envío",
  accepted: "Aceptada por WhatsApp",
  uncertain: "Envío sin confirmar: revisar",
  failed: "No se envió: requiere atención",
  cancelled: "Respuesta cancelada",
};
export function WhatsAppInbox({
  api = inboxApi,
  demonstration = false,
}: {
  api?: InboxApi;
  demonstration?: boolean;
}) {
  const [rows, setRows] = useState<InboxConversation[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null),
    [detail, setDetail] = useState<InboxDetail | null>(null),
    [detailError, setDetailError] = useState("");
  const [busy, setBusy] = useState(false),
    saving = useRef(false),
    sequence = useRef(0);
  const selected = rows.find((x) => x.id === selectedId) ?? null,
    detailId = selected?.id,
    detailVersion = selected?.version;
  const reload = useCallback(async () => {
    const key = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const next = await api.list();
      if (key === sequence.current) setRows(next);
    } catch (e) {
      if (key === sequence.current)
        setError(e instanceof Error ? e.message : "No se pudo cargar WhatsApp.");
    } finally {
      if (key === sequence.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    const requests = sequence;
    void reload();
    return () => {
      requests.current++;
    };
  }, [reload]);
  useEffect(() => {
    if (!detailId) return;
    let active = true;
    setDetail(null);
    setDetailError("");
    api
      .detail(detailId)
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch(() => {
        if (active)
          setDetailError(
            "No se pudo cargar toda la conversación. Actualiza antes de aprobar una respuesta.",
          );
      });
    return () => {
      active = false;
    };
  }, [api, detailId, detailVersion]);
  async function act(task: () => Promise<void>) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await task();
      await reload();
      if (detailId) setDetail(await api.detail(detailId));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo confirmar la operación.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const timeline = detail
    ? [
        ...detail.messages.map((x) => ({
          ...x,
          direction: "inbound" as const,
          at: x.occurred_at,
          status: "",
          reviewed_at: null,
        })),
        ...detail.replies.map((x) => ({ ...x, direction: "outbound" as const, at: x.created_at })),
      ].sort((a, b) => a.at.localeCompare(b.at))
    : [];
  return (
    <section
      className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5"
      aria-label="Conversaciones de WhatsApp"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl">
            <MessageCircle className="size-5" />
            Conversaciones de WhatsApp
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Revisa lo que pregunta cada persona y lo que responde el agente. Las primeras cinco
            respuestas se aprueban antes de enviarlas.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
          <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} />
          Actualizar conversaciones
        </Button>
      </header>
      {demonstration && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          Demostración con conversaciones ficticias. Aprobar aquí no envía mensajes.
        </p>
      )}
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
        >
          {error}
        </p>
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Cargando conversaciones…</p>
      ) : !rows.length ? (
        <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
          Todavía no hay consultas recibidas en esta bandeja. Esto no confirma que la conexión esté
          activa; tus mensajes anteriores siguen en WhatsApp Business.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {rows.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setSelectedId(row.id)}
              className="min-w-0 rounded-xl border p-4 text-left transition-colors hover:bg-muted/40"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <strong className="break-words">{row.name || "Contacto de WhatsApp"}</strong>
                <span
                  className={
                    row.needs_attention
                      ? "rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-950"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {row.needs_attention
                    ? "Requiere tu atención"
                    : row.mode === "human"
                      ? "Atención personal"
                      : row.mode === "stopped"
                        ? "Automatización detenida"
                        : "Atención inicial"}
                </span>
              </div>
              <p className="mt-1 text-sm">{row.requested_piece || "Consulta sobre el medallón"}</p>
              <p className="mt-2 text-xs text-muted-foreground">{time(row.latest_at)}</p>
            </button>
          ))}
        </div>
      )}
      {rows.length === 200 && (
        <p className="text-xs text-muted-foreground">
          Se muestran las 200 conversaciones más recientes.
        </p>
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open && !busy) setSelectedId(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selected?.name || "Conversación de WhatsApp"}</DialogTitle>
            <DialogDescription>
              {selected?.customer_id} · Los mensajes se conservan para el seguimiento de esta
              oportunidad.
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await api.takeover(selected.id, selected.version);
                      toast.success(
                        "La conversación queda bajo tu atención; el agente permanece en pausa.",
                      );
                    })
                  }
                >
                  <UserRound className="size-4" />
                  Tomar conversación
                </Button>
                {!demonstration && /^\d{8,15}$/.test(selected.customer_id) && (
                  <Button variant="outline" asChild>
                    <a
                      href={"https://wa.me/" + selected.customer_id}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir en WhatsApp
                    </a>
                  </Button>
                )}
              </div>
              {selected.handoff_reason && (
                <p className="rounded-lg bg-muted p-3 text-sm">{selected.handoff_reason}</p>
              )}
            </>
          )}
          {detailError ? (
            <p role="alert" className="text-sm text-destructive">
              {detailError}
            </p>
          ) : !detail ? (
            <p className="text-sm text-muted-foreground">Cargando mensajes…</p>
          ) : (
            <ol className="space-y-3">
              {timeline.map((item) => {
                const catalog =
                  item.direction === "outbound" ? decodeCatalogReply(item.body) : null;
                return (
                  <li
                    key={item.direction + item.id}
                    className={
                      item.direction === "inbound"
                        ? "mr-6 rounded-xl border p-3"
                        : "ml-6 rounded-xl border bg-muted/40 p-3"
                    }
                  >
                    <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        {item.direction === "inbound"
                          ? "Cliente"
                          : "Agente · " +
                            (demonstration && item.status === "accepted"
                              ? "Aprobada en demostración"
                              : (labels[item.status] ?? "Estado por comprobar"))}
                      </span>
                      <span>{time(item.at)}</span>
                    </div>
                    {catalog ? (
                      <div className="space-y-2 text-sm">
                        <p>Opciones de la Última Cena para compartir con el cliente:</p>
                        <ul className="list-inside list-disc">
                          {catalog.items.map((media, index) => (
                            <li key={media.key}>
                              Opción {index + 1}: {media.title} ·{" "}
                              {media.type === "video" ? "Video" : "Foto"}
                            </li>
                          ))}
                        </ul>
                        <p className="text-muted-foreground">
                          Se pregunta cuál le interesa y la conversación queda bajo tu atención para
                          continuar.
                        </p>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap break-words text-sm">{item.body}</p>
                    )}
                    {item.direction === "outbound" && item.status === "draft" && (
                      <Button
                        className="mt-3"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void act(async () => {
                            const result = await api.review(item.id);
                            toast.success(
                              demonstration
                                ? "Respuesta aprobada en demostración. No se envió ningún mensaje."
                                : result.status === "accepted"
                                  ? "WhatsApp aceptó la respuesta. Todavía no confirma su lectura."
                                  : "Revisión guardada. El envío aún no está confirmado.",
                            );
                          })
                        }
                      >
                        {busy ? "Comprobando…" : "Aprobar esta respuesta"}
                      </Button>
                    )}
                    {item.direction === "outbound" &&
                      item.status === "accepted" &&
                      !item.reviewed_at && (
                        <Button
                          variant="outline"
                          className="mt-3"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void act(async () => {
                              await api.review(item.id);
                              toast.success("Respuesta marcada como revisada.");
                            })
                          }
                        >
                          Marcar como revisada
                        </Button>
                      )}
                  </li>
                );
              })}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

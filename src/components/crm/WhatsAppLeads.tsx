import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { loadLabels, setContactPaused, setManualLabel, type LeadLabelRow } from "@/lib/crm/follow-up-repo";
import { LEAD_LABELS, type LeadLabel } from "@/lib/crm/follow-up-templates";
import { Link } from "@tanstack/react-router";
import { MessageCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { useCrmData } from "@/lib/crm/use-crm-data";
import { duplicatePhones, whatsappLeads } from "@/lib/crm/follow-ups";
import { whatsappContact } from "@/lib/crm/model";

export const shortDateTime = (value: string) =>
  new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

export function WhatsAppLeads() {
  const { clients } = useStore();
  const { opportunities, conversations, loading, error, inboxError, reload } = useCrmData();
  const [query, setQuery] = useState("");
  const [labels, setLabels] = useState<Map<string, LeadLabelRow> | null>(null);
  const [labelsNote, setLabelsNote] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const refreshLabels = useCallback(async () => {
    try {
      setLabels(await loadLabels());
      setLabelsNote("");
    } catch (e) {
      setLabels(null);
      setLabelsNote(e instanceof Error ? e.message : "Etiquetas no disponibles.");
    }
  }, []);
  useEffect(() => {
    void refreshLabels();
  }, [refreshLabels]);
  async function changeLabel(id: string, value: string) {
    if (saving) return;
    setSaving(id);
    try {
      await setManualLabel(id, value === "auto" ? null : (value as LeadLabel));
      await refreshLabels();
      toast.success("Etiqueta guardada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar la etiqueta.");
    } finally {
      setSaving(null);
    }
  }
  async function togglePause(id: string, paused: boolean) {
    if (saving) return;
    setSaving(id);
    try {
      await setContactPaused(id, paused);
      await refreshLabels();
      toast.success(paused ? "Seguimiento pausado para este contacto." : "Seguimiento reanudado para este contacto.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar la pausa.");
    } finally {
      setSaving(null);
    }
  }
  const leads = useMemo(
    () => whatsappLeads(conversations, opportunities, clients),
    [conversations, opportunities, clients],
  );
  const dupes = useMemo(() => duplicatePhones(clients), [clients]);
  const q = query.trim().toLowerCase();
  const shown = q
    ? leads.filter((l) =>
        [l.name, l.phone, l.artwork, l.stage].some((v) => v.toLowerCase().includes(q)),
      )
    : leads;
  const failure = error || inboxError;

  return (
    <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl">Interesados de WhatsApp</h2>
          <p className="text-sm text-muted-foreground">
            {loading ? "Cargando…" : `${leads.length} interesados · ${leads.filter((l) => !l.client).length} sin ficha de cliente`}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void reload()} disabled={loading}>
          <RefreshCw className="size-4" /> Actualizar
        </Button>
      </div>
      {failure && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {failure}
        </p>
      )}
      {dupes.length > 0 && (
        <p className="mb-3 rounded-md border border-gold/40 bg-gold/10 p-2 text-sm">
          Hay {dupes.length} teléfono(s) repetidos en más de una ficha de cliente. No se fusionan
          solos: revísalos en Clientes.
        </p>
      )}
      {labelsNote && <p className="mb-3 text-xs text-muted-foreground">{labelsNote}</p>}
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar por nombre, teléfono, obra o estado"
        aria-label="Buscar interesados"
        className="mb-3"
      />
      <ul className="divide-y divide-border">
        {shown.map((l) => {
          const wa = whatsappContact(l.phone);
          return (
            <li key={l.conversationId} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <span className="truncate">{l.name}</span>
                  {(() => {
                    const row = labels?.get(l.conversationId);
                    const effective = row ? (row.manual_label ?? row.auto_label) : null;
                    return (
                      <select
                        aria-label={`Etiqueta de ${l.name}`}
                        className="rounded border border-border bg-background px-1.5 py-0.5 text-xs font-normal"
                        disabled={!labels || saving === l.conversationId}
                        value={row?.manual_label ?? "auto"}
                        onChange={(e) => void changeLabel(l.conversationId, e.target.value)}
                        title={row?.reason}
                      >
                        <option value="auto">
                          {effective && !row?.manual_label ? `${effective} (auto)` : row ? `Automática: ${row.auto_label}` : "Sin clasificar"}
                        </option>
                        {LEAD_LABELS.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
                  {labels && (
                    <button
                      type="button"
                      className="rounded border border-border px-1.5 py-0.5 text-xs font-normal hover:bg-muted"
                      disabled={saving === l.conversationId}
                      onClick={() => void togglePause(l.conversationId, !labels.get(l.conversationId)?.follow_up_paused)}
                    >
                      {labels.get(l.conversationId)?.follow_up_paused ? "Seguimiento en pausa · reanudar" : "Pausar seguimiento"}
                    </button>
                  )}
                  {l.needsAttention && (
                    <span className="ml-2 rounded bg-gold/20 px-1.5 py-0.5 text-xs">Requiere atención</span>
                  )}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {l.phone} · {l.artwork || "Obra sin indicar"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span>{l.stage}</span>
                <span className="text-muted-foreground">Último mensaje: {shortDateTime(l.lastMessageAt)}</span>
                {l.client ? (
                  <Link to="/clientes" className="underline underline-offset-4">
                    Ficha {l.client.code ?? l.client.name}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Sin ficha</span>
                )}
                {wa && (
                  <a
                    href={`https://wa.me/${wa}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline underline-offset-4"
                    aria-label={`Abrir WhatsApp de ${l.name}`}
                  >
                    <MessageCircle className="size-4" /> Abrir chat
                  </a>
                )}
              </div>
            </li>
          );
        })}
        {!loading && shown.length === 0 && (
          <li className="py-3 text-sm text-muted-foreground">No hay interesados para mostrar.</li>
        )}
      </ul>
    </section>
  );
}

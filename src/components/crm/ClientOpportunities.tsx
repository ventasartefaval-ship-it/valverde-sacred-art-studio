import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { useCrmData } from "@/lib/crm/use-crm-data";
import { findClient } from "@/lib/crm/follow-ups";

/** Oportunidades y conversaciones de WhatsApp de una ficha (solo lectura). */
export function ClientOpportunities({ clientId }: { clientId: string }) {
  const { clients } = useStore();
  const { opportunities, conversations, loading, error } = useCrmData();
  const mine = useMemo(
    () => opportunities.filter((o) => findClient(o, clients)?.id === clientId),
    [opportunities, clients, clientId],
  );
  const convo = new Map(conversations.map((c) => [c.opportunity_id, c]));
  if (loading) return <p className="text-sm text-muted-foreground">Cargando oportunidades…</p>;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Oportunidades del CRM</h3>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {mine.length === 0 && !error && (
        <p className="text-sm text-muted-foreground">Sin oportunidades vinculadas.</p>
      )}
      <ul className="space-y-1 text-sm">
        {mine.map((o) => {
          const c = convo.get(o.id);
          return (
            <li key={o.id} className="rounded border border-border p-2">
              <p className="font-medium">
                {o.artwork} · {o.stage}
              </p>
              <p className="text-xs text-muted-foreground">
                {c
                  ? `WhatsApp · último mensaje ${new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(c.latest_at))}`
                  : "Registrada en el CRM"}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

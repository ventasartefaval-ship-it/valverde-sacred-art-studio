import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { MessageCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { useCrmData } from "@/lib/crm/use-crm-data";
import { findClient, groupFollowUps } from "@/lib/crm/follow-ups";
import { ecuadorToday, whatsappContact, type Opportunity } from "@/lib/crm/model";

const day = (d: string) =>
  new Intl.DateTimeFormat("es-EC", { day: "2-digit", month: "short", timeZone: "UTC" }).format(
    new Date(d + "T12:00:00Z"),
  );

export function FollowUpsBoard() {
  const { clients } = useStore();
  const { opportunities, conversations, loading, error, reload } = useCrmData();
  const today = ecuadorToday();
  const groups = useMemo(() => groupFollowUps(opportunities, today), [opportunities, today]);
  const lastMessage = useMemo(
    () => new Map(conversations.map((c) => [c.opportunity_id, c.latest_at])),
    [conversations],
  );
  const sections: { title: string; hint: string; rows: Opportunity[]; tone?: string }[] = [
    { title: "Vencidos", hint: "La fecha de seguimiento ya pasó", rows: groups.overdue, tone: "text-destructive" },
    { title: "Hoy", hint: "Pendientes para hoy", rows: groups.today },
    { title: "Próximos 7 días", hint: "Seguimientos ya programados", rows: groups.upcoming },
    { title: "Sin fecha", hint: "Contactos abiertos sin próximo paso", rows: groups.noDate },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Fecha de Guayaquil: {day(today)}. Solo se muestran oportunidades abiertas. Los mensajes
          automáticos de seguimiento aún no están activados.
        </p>
        <Button size="sm" variant="outline" onClick={() => void reload()} disabled={loading}>
          <RefreshCw className="size-4" /> Actualizar
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {sections.map((s) => (
          <section key={s.title} className="rounded-lg border border-border bg-card p-4">
            <h2 className={`font-display text-xl ${s.tone ?? ""}`}>
              {s.title} <span className="text-base text-muted-foreground">({s.rows.length})</span>
            </h2>
            <p className="mb-2 text-xs text-muted-foreground">{s.hint}</p>
            <ul className="divide-y divide-border">
              {s.rows.map((o) => {
                const client = findClient(o, clients);
                const wa = whatsappContact(o.phone);
                const last = lastMessage.get(o.id);
                return (
                  <li key={o.id} className="py-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{o.contact_name}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {o.artwork} · {o.stage}
                        </p>
                        <p className="text-sm">{o.next_action || "Sin próximo paso"}</p>
                        <p className="text-xs text-muted-foreground">
                          {o.next_follow_up ? `Seguimiento: ${day(o.next_follow_up)}` : "Sin fecha"}
                          {last && ` · Último mensaje: ${new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", day: "2-digit", month: "short" }).format(new Date(last))}`}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1 text-sm">
                        <Link to="/crm" className="underline underline-offset-4">
                          Abrir en CRM
                        </Link>
                        {client && (
                          <Link to="/clientes" className="underline underline-offset-4">
                            Ficha
                          </Link>
                        )}
                        {wa && (
                          <a
                            href={`https://wa.me/${wa}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Abrir WhatsApp de ${o.contact_name}`}
                            className="inline-flex items-center gap-1 underline underline-offset-4"
                          >
                            <MessageCircle className="size-4" /> Chat
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
              {!loading && s.rows.length === 0 && (
                <li className="py-2 text-sm text-muted-foreground">Nada aquí.</li>
              )}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

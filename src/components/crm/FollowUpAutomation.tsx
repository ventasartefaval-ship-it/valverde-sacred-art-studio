import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Pause, Play, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useCrmData } from "@/lib/crm/use-crm-data";
import {
  DEFAULT_RULES,
  FOLLOW_UP_STATUS,
  FollowUpsNotActivated,
  cancelItem,
  loadFollowUps,
  runNow,
  saveRules,
  setSelected,
  type FollowUpEvent,
  type FollowUpItem,
  type FollowUpRules,
} from "@/lib/crm/follow-up-repo";
import {
  SUGGESTED_TEMPLATES,
  followUpTextProblems,
} from "@/lib/crm/follow-up-templates";

const when = (v: string) =>
  new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(v));
const FILTERS = {
  Todos: () => true,
  Programados: (i: FollowUpItem) => i.status === "planned" || i.status === "processing",
  Simulados: (i: FollowUpItem) => i.status === "simulated" || i.status === "sent",
  "Bloqueados y errores": (i: FollowUpItem) => i.status === "blocked" || i.status === "failed",
  Cancelados: (i: FollowUpItem) => i.status === "cancelled",
} as const;

export function FollowUpAutomation() {
  const crm = useCrmData();
  const [rules, setRules] = useState<FollowUpRules>(DEFAULT_RULES);
  const [queue, setQueue] = useState<FollowUpItem[]>([]);
  const [events, setEvents] = useState<FollowUpEvent[]>([]);
  const [selected, setSel] = useState<Set<string>>(new Set());
  const [state, setState] = useState<"loading" | "ready" | "inactive" | "error">("loading");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<keyof typeof FILTERS>("Todos");
  const [open, setOpen] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setState("loading");
    try {
      const d = await loadFollowUps();
      setRules(d.rules);
      setQueue(d.queue);
      setEvents(d.events);
      setSel(d.selected);
      setState("ready");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error al cargar.");
      setState(e instanceof FollowUpsNotActivated ? "inactive" : "error");
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const opps = useMemo(() => new Map(crm.opportunities.map((o) => [o.id, o])), [crm.opportunities]);
  const convs = useMemo(() => new Map(crm.conversations.map((c) => [c.id, c])), [crm.conversations]);
  const disabled = state !== "ready" || busy;
  const problems = [
    ...followUpTextProblems(rules.message_a),
    ...followUpTextProblems(rules.message_b),
  ];
  const older = crm.conversations.filter(
    (c) => !rules.enroll_after || c.latest_at < rules.enroll_after,
  );

  async function persist(next: FollowUpRules, ok: string) {
    if (busy) return;
    setBusy(true);
    try {
      setRules({ ...DEFAULT_RULES, ...(await saveRules(next)) });
      toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }
  async function act(fn: () => Promise<unknown>, ok: string) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo completar.");
    } finally {
      setBusy(false);
    }
  }
  const num = (k: keyof FollowUpRules) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setRules({ ...rules, [k]: Number(e.target.value) });

  return (
    <section className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">Seguimiento automático de WhatsApp</h2>
          <p className="mt-1 flex items-center gap-1.5 text-sm">
            <ShieldCheck className="size-4 text-gold" />
            <strong>{rules.enabled ? "Activo" : "Pausado"}</strong> · Modo simulación obligatorio:
            ningún mensaje se envía a clientes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={rules.enabled ? "outline" : "default"}
            disabled={disabled || (!rules.enabled && problems.length > 0)}
            onClick={() =>
              void persist(
                { ...rules, enabled: !rules.enabled },
                rules.enabled ? "Seguimiento pausado." : "Seguimiento activado en simulación.",
              )
            }
          >
            {rules.enabled ? <Pause className="size-4" /> : <Play className="size-4" />}
            {rules.enabled ? "Pausar" : "Activar (simulación)"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => void act(runNow, "Revisión terminada en simulación.")}
          >
            <RefreshCw className="size-4" /> Ejecutar revisión ahora
          </Button>
        </div>
      </div>

      {state === "loading" && <p className="text-sm text-muted-foreground">Cargando…</p>}
      {(state === "inactive" || state === "error") && (
        <p role="alert" className="rounded-md border border-gold/40 bg-gold/10 p-3 text-sm">
          {message}
        </p>
      )}

      <div className="rounded-md border border-border p-3 text-sm">
        <p className="font-medium">Envío real: bloqueado hasta cumplir todo esto</p>
        <ul className="mt-1 space-y-0.5">
          <li>✗ Plantillas A y B creadas y aprobadas por Meta {rules.template_a && rules.template_b ? "(nombres escritos; aprobación sin verificar)" : ""}</li>
          <li>✓ Baja de mensajes: «no más mensajes» detiene la conversación</li>
          <li>✗ Consentimiento revisado por la propietaria para escribir a estos contactos</li>
          <li>✗ Prueba controlada con tu propio número</li>
          <li>✗ Activación del envío real aprobada por ti (cambio aparte)</li>
        </ul>
      </div>

      <details className="rounded-md border border-border p-3">
        <summary className="cursor-pointer font-medium">Reglas</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            1.er seguimiento tras (horas sin respuesta del cliente)
            <Input type="number" min={1} value={rules.first_after_hours} onChange={num("first_after_hours")} />
          </label>
          <label className="text-sm">
            2.º seguimiento tras (horas desde su último mensaje)
            <Input type="number" min={2} value={rules.second_after_hours} onChange={num("second_after_hours")} />
          </label>
          <label className="text-sm">
            Seguimientos por oportunidad (1 recomendado)
            <Input type="number" min={1} max={2} value={rules.max_attempts} onChange={num("max_attempts")} />
          </label>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label>
              Desde (hora Guayaquil)
              <Input type="number" min={0} max={23} value={rules.window_start_hour} onChange={num("window_start_hour")} />
            </label>
            <label>
              Hasta
              <Input type="number" min={1} max={24} value={rules.window_end_hour} onChange={num("window_end_hour")} />
            </label>
          </div>
          {(["a", "b"] as const).map((n) => (
            <div key={n} className="space-y-2 sm:col-span-2">
              <label className="block text-sm">
                Tipo {n.toUpperCase()} · para «{n === "a" ? "Solo consultó" : "Interesado"}» (texto dentro de 24 h del último mensaje del cliente)
                <Textarea
                  value={rules[`message_${n}`]}
                  onChange={(e) => setRules({ ...rules, [`message_${n}`]: e.target.value })}
                  rows={2}
                />
              </label>
              <label className="block text-sm">
                Plantilla aprobada por Meta para el tipo {n.toUpperCase()} (obligatoria fuera de 24 h)
                <Input
                  value={rules[`template_${n}`]}
                  onChange={(e) =>
                    setRules({ ...rules, [`template_${n}`]: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })
                  }
                  placeholder="Vacío = se bloquea, nunca se usa texto libre"
                />
              </label>
            </div>
          ))}
        </div>
        {problems.length > 0 && (
          <ul className="mt-2 text-sm text-destructive">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Un solo seguimiento por oportunidad por defecto. «Listo para comprar» y «Cliente» no
          reciben seguimiento automático: «Listo para comprar» crea una tarea de atención prioritaria. Se detiene si el cliente responde, si tomas el control, si pide no recibir mensajes, o si la
          venta se gana o se pierde. Las respuestas del asistente no reinician el plazo.
        </p>
        <Button
          className="mt-3"
          size="sm"
          disabled={disabled || problems.length > 0}
          onClick={() => void persist(rules, "Reglas guardadas.")}
        >
          Guardar reglas
        </Button>
      </details>

      <details className="rounded-md border border-border p-3">
        <summary className="cursor-pointer font-medium">
          Conversaciones anteriores ({older.length}) · solo entran si las eliges
        </summary>
        <ul className="mt-2 divide-y divide-border">
          {older.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
              <Checkbox
                id={"sel-" + c.id}
                checked={selected.has(c.id)}
                disabled={disabled}
                onCheckedChange={(v) =>
                  void act(() => setSelected(c.id, v === true), v ? "Conversación incluida." : "Conversación excluida.")
                }
              />
              <label htmlFor={"sel-" + c.id} className="min-w-0 flex-1 truncate">
                {opps.get(c.opportunity_id)?.contact_name ?? c.name} ·{" "}
                {opps.get(c.opportunity_id)?.artwork ?? "Obra sin indicar"} · último mensaje {when(c.latest_at)}
              </label>
            </li>
          ))}
          {older.length === 0 && <li className="py-2 text-sm text-muted-foreground">No hay.</li>}
        </ul>
      </details>

      <div>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
              {f} ({queue.filter(FILTERS[f]).length})
            </Button>
          ))}
        </div>
        <ul className="divide-y divide-border">
          {queue.filter(FILTERS[filter]).map((i) => {
            const o = opps.get(i.opportunity_id);
            const c = convs.get(i.conversation_id);
            const history = events.filter((e) => e.queue_id === i.id);
            return (
              <li key={i.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {o?.contact_name ?? c?.name ?? "Contacto"} · Seguimiento tipo {i.follow_up_type}
                    </p>
                    <p className="text-muted-foreground">
                      {o?.artwork ?? "Obra sin indicar"} · Último mensaje del cliente: {when(i.base_at)}
                    </p>
                    <p>
                      {FOLLOW_UP_STATUS[i.status]} · {i.status === "planned" ? "Fecha prevista" : "Actualizado"}:{" "}
                      {when(i.status === "planned" ? i.due_at : i.updated_at)}
                      {i.send_mode && ` · ${i.send_mode === "template" ? `Plantilla ${i.template_name || "(falta)"}` : "Texto libre (<24 h)"}`}
                    </p>
                    {i.reason && (
                      <p className={i.status === "blocked" || i.status === "failed" ? "text-destructive" : "text-muted-foreground"}>
                        {i.reason}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setOpen(open === i.id ? null : i.id)}>
                      Historial
                    </Button>
                    {["planned", "blocked", "failed"].includes(i.status) && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => cancelItem(i.id), "Seguimiento cancelado.")}>
                        Cancelar
                      </Button>
                    )}
                  </div>
                </div>
                {open === i.id && (
                  <ol className="mt-2 space-y-1 border-l border-border pl-4 text-xs">
                    {i.body && <li>Texto: «{i.body}»</li>}
                    {history.map((e) => (
                      <li key={e.id}>
                        {when(e.created_at)} · {e.event} {e.detail && `— ${e.detail}`}
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
          {state === "ready" && queue.filter(FILTERS[filter]).length === 0 && (
            <li className="py-2 text-sm text-muted-foreground">Sin seguimientos en esta vista.</li>
          )}
        </ul>
      </div>

      <details className="rounded-md border border-border p-3">
        <summary className="cursor-pointer font-medium">Plantillas sugeridas para crear en Meta</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          Aún no existen en Meta. Debes crearlas en WhatsApp Manager y esperar su aprobación antes de
          escribir su nombre arriba. Categoría prevista: Marketing.
        </p>
        {SUGGESTED_TEMPLATES.map((t) => (
          <div key={t.name} className="mt-2 rounded border border-border p-2 text-sm">
            <p className="font-mono text-xs">{t.name}</p>
            <p>{t.body}</p>
          </div>
        ))}
      </details>
    </section>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Pause, Play, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { getFollowUpTemplates, submitFollowUpTemplate } from "@/lib/crm/follow-up-meta.functions";
import type { MetaTemplateState } from "@/lib/crm/follow-up-meta.server";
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
import { followUpTextProblems } from "@/lib/crm/follow-up-templates";
const META_STATUS: Record<MetaTemplateState["status"], string> = {
  APPROVED: "Aprobada por Meta",
  PENDING: "En revisión de Meta",
  REJECTED: "Rechazada por Meta",
  NOT_SUBMITTED: "Sin enviar a Meta",
  OTHER: "Otro estado en Meta",
};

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
  const [meta, setMeta] = useState<MetaTemplateState[] | null>(null);
  const [metaNote, setMetaNote] = useState("");
  const fetchTemplates = useServerFn(getFollowUpTemplates);
  const sendTemplate = useServerFn(submitFollowUpTemplate);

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

  // Estado real de las plantillas para los textos GUARDADOS. Solo una plantilla
  // APROBADA para el texto exacto queda asignada; si no, el campo queda vacío.
  const checkMeta = useCallback(
    async (current: FollowUpRules, saved: boolean) => {
      setMetaNote("Consultando a Meta…");
      try {
        const states = await fetchTemplates({ data: { A: current.message_a, B: current.message_b } });
        setMeta(states);
        setMetaNote("");
        const want = {
          template_a: states.find((s) => s.kind === "A" && s.status === "APPROVED")?.name ?? "",
          template_b: states.find((s) => s.kind === "B" && s.status === "APPROVED")?.name ?? "",
        };
        if (saved && (want.template_a !== current.template_a || want.template_b !== current.template_b)) {
          const next = { ...DEFAULT_RULES, ...(await saveRules({ ...current, ...want })) };
          setRules(next);
        }
      } catch (e) {
        setMeta(null);
        setMetaNote(e instanceof Error ? e.message : "No se pudo consultar a Meta.");
      }
    },
    [fetchTemplates],
  );
  const [savedOnce, setSavedOnce] = useState(false);
  useEffect(() => {
    if (state === "ready" && !savedOnce) {
      setSavedOnce(true);
      void checkMeta(rules, true);
    }
  }, [state, savedOnce, checkMeta, rules]);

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
          <li>
            {rules.template_a && rules.template_b ? "✓" : "✗"} Plantillas A y B aprobadas por Meta{" "}
            {meta ? `(A: ${META_STATUS[(meta[0]?.status ?? "OTHER")]} · B: ${META_STATUS[(meta[1]?.status ?? "OTHER")]})` : metaNote ? `(${metaNote})` : ""}
            <Button size="sm" variant="link" className="h-auto p-0 pl-2" disabled={busy} onClick={() => void checkMeta(rules, true)}>
              Actualizar estado
            </Button>
          </li>
          <li>✓ Baja de mensajes: «no más mensajes» detiene la conversación</li>
          <li>✗ Consentimiento revisado por la propietaria para escribir a estos contactos</li>
          <li>✗ Prueba controlada con tu propio número</li>
          <li>✗ Activación del envío real aprobada por ti (cambio aparte)</li>
        </ul>
      </div>

      <details className="rounded-md border border-border p-3">
        <summary className="cursor-pointer font-medium">Reglas</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <p className="text-sm sm:col-span-2">
            Un solo seguimiento por oportunidad, a las 72 h (tercer día) del primer mensaje del cliente. Si la
            conversación sigue activa se espera a 24 h de silencio; siempre con plantilla aprobada por Meta.
          </p>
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
                Tipo {n.toUpperCase()} · para «{n === "a" ? "Solo consultó" : "Interesado"}» — es el texto exacto de la plantilla de Meta; si lo cambias, hay que enviarla otra vez a revisión
                <Textarea
                  value={rules[`message_${n}`]}
                  onChange={(e) => setRules({ ...rules, [`message_${n}`]: e.target.value })}
                  rows={2}
                />
              </label>
              <TemplateStatus
                state={meta?.find((m) => m.kind === n.toUpperCase())}
                busy={busy}
                onSubmit={() =>
                  void act(async () => {
                    await saveRules(rules);
                    await sendTemplate({ data: { kind: n === "a" ? "A" : "B", text: rules[`message_${n}`] } });
                    await checkMeta(rules, true);
                  }, "Plantilla enviada a revisión de Meta. Puede tardar hasta 48 h.")
                }
              />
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
          Un solo seguimiento por oportunidad, sin aprobar cada envío. «Listo para comprar» y «Cliente» no
          reciben seguimiento automático: «Listo para comprar» crea una tarea de atención prioritaria. Se aplaza si la conversación sigue activa o si pausas al contacto; se detiene si tomas el control, si pide no recibir mensajes, o si la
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
                      {i.send_mode && ` · ${i.send_mode === "template" ? `Plantilla ${i.template_name || "(falta)"}` : ""}`}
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

    </section>
  );
}

function TemplateStatus({
  state,
  busy,
  onSubmit,
}: {
  state: MetaTemplateState | undefined;
  busy: boolean;
  onSubmit: () => void;
}) {
  if (!state) return <p className="text-xs text-muted-foreground">Estado en Meta: sin consultar.</p>;
  const tone =
    state.status === "APPROVED" ? "text-foreground" : state.status === "REJECTED" ? "text-destructive" : "text-muted-foreground";
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className={tone}>
        Plantilla oficial: <strong>{META_STATUS[state.status]}</strong>
        {state.detail && ` · ${state.detail}`} · <span className="font-mono">{state.name}</span>
      </span>
      {(state.status === "NOT_SUBMITTED" || state.status === "REJECTED") && (
        <Button size="sm" variant="outline" disabled={busy} onClick={onSubmit}>
          <Send className="size-3.5" /> Guardar y enviar a revisión de Meta
        </Button>
      )}
    </div>
  );
}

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { inboundMessageCounts } from "@/lib/crm/inbox-repo";
import { useCrmData } from "@/lib/crm/use-crm-data";
import {
  DEFAULT_RULES,
  FOLLOW_UP_STATUS,
  FollowUpsNotActivated,
  cancelItem,
  followUpImageUrl,
  uploadFollowUpImage,
  loadFollowUps,
  loadFollowUpClock,
  type FollowUpClockRun,
  runNow,
  saveRules,
  setSelected,
  type FollowUpEvent,
  type FollowUpItem,
  type FollowUpRules,
} from "@/lib/crm/follow-up-repo";
import { followUpTextProblems } from "@/lib/crm/follow-up-templates";
type Kind = "A1" | "A2" | "B1" | "B2";
const KINDS: { kind: Kind; msg: "message_a" | "message_a2" | "message_b" | "message_b2"; tpl: "template_a" | "template_a2" | "template_b" | "template_b2"; title: string }[] = [
  { kind: "A1", msg: "message_a", tpl: "template_a", title: "«Solo consultó / no respondió» · 1.er seguimiento (con imagen del medallón)" },
  { kind: "A2", msg: "message_a2", tpl: "template_a2", title: "«Solo consultó / no respondió» · 2.º seguimiento" },
  { kind: "B1", msg: "message_b", tpl: "template_b", title: "«Interesado» · 1.er seguimiento" },
  { kind: "B2", msg: "message_b2", tpl: "template_b2", title: "«Interesado» · 2.º seguimiento (opcional)" },
];
const metaInputs = (r: FollowUpRules) =>
  Object.fromEntries(KINDS.map((k) => [k.kind, { text: r[k.msg], image: k.kind === "A1" ? r.image_path : "" }])) as Record<
    Kind,
    { text: string; image: string }
  >;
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
  const [wroteFilter, setWroteFilter] = useState<"all" | "once" | "several">("all");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [meta, setMeta] = useState<MetaTemplateState[] | null>(null);
  const [metaNote, setMetaNote] = useState("");
  const [clock, setClock] = useState<FollowUpClockRun | null>(null);
  const [clockError, setClockError] = useState("");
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
      try {
        setClock(await loadFollowUpClock());
        setClockError("");
      } catch (e) {
        setClockError(e instanceof Error ? e.message : "No se pudo consultar el reloj automático.");
      }
      setCounts(await inboundMessageCounts().catch(() => ({})));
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
        const states = await fetchTemplates({ data: metaInputs(current) });
        setMeta(states);
        setMetaNote("");
        const want = Object.fromEntries(
          KINDS.map((k) => [k.tpl, states.find((x) => x.kind === k.kind && x.status === "APPROVED")?.name ?? ""]),
        ) as Partial<FollowUpRules>;
        if (saved && KINDS.some((k) => want[k.tpl] !== current[k.tpl])) {
          setRules({ ...DEFAULT_RULES, ...(await saveRules({ ...current, ...want })) });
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
    ...new Set(KINDS.flatMap((k) => followUpTextProblems(rules[k.msg]))),
    ...(rules.a2_day <= rules.a1_day || rules.b2_day <= rules.b1_day ? ["El 2.º seguimiento debe ser después del 1.º."] : []),
  ];
  const older = crm.conversations.filter(
    (c) => !rules.enroll_after || c.latest_at < rules.enroll_after,
  );
  const wrote = (id: string) => counts[id] ?? 0;
  const olderFiltered = older.filter(
    (c) => wroteFilter === "all" || (wroteFilter === "once" ? wrote(c.id) <= 1 : wrote(c.id) > 1),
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
        <p className="mb-2 text-muted-foreground">
          {clockError || (clock
            ? `Última revisión automática: ${when(clock.started_at)} · ${({ running: "En curso", ok: "Terminada en simulación", paused: "Pausado", blocked: "Bloqueado", error: "Error: requiere revisión" } as const)[clock.status]}`
            : "Revisión automática: aún no se registra una ejecución.")}
        </p>
        <p className="font-medium">Envío real: bloqueado hasta cumplir todo esto</p>
        <ul className="mt-1 space-y-0.5">
          <li>
            {KINDS.every((k) => (k.kind === "A2" && !rules.a2_enabled) || (k.kind === "B2" && !rules.b2_enabled) || rules[k.tpl]) ? "✓" : "✗"}{" "}
            Plantillas en uso aprobadas por Meta{" "}
            {meta ? `(${meta.map((m) => `${m.kind}: ${META_STATUS[m.status]}`).join(" · ")})` : metaNote ? `(${metaNote})` : ""}
            <Button size="sm" variant="link" className="h-auto p-0 pl-2" disabled={busy} onClick={() => void checkMeta(rules, true)}>
              Actualizar estado
            </Button>
          </li>
          <li>{rules.image_path ? "✓" : "✗"} Imagen del medallón para el 1.er seguimiento a quien no respondió</li>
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
            Días contados desde el primer mensaje del cliente. Máximo 2 seguimientos por oportunidad. Si el cliente
            responde, lo pendiente se recalcula desde su último mensaje; si la conversación sigue activa se espera a 24 h
            de silencio. Siempre con plantilla aprobada por Meta.
          </p>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label>
              «Solo consultó»: 1.º el día
              <Input type="number" min={1} max={30} value={rules.a1_day} onChange={num("a1_day")} />
            </label>
            <label>
              2.º el día
              <Input type="number" min={2} max={60} value={rules.a2_day} disabled={!rules.a2_enabled} onChange={num("a2_day")} />
            </label>
            <label className="col-span-2 flex items-center gap-2">
              <Checkbox checked={rules.a2_enabled} onCheckedChange={(v) => setRules({ ...rules, a2_enabled: v === true })} />
              2.º seguimiento si no respondió
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label>
              «Interesado»: 1.º el día
              <Input type="number" min={1} max={30} value={rules.b1_day} onChange={num("b1_day")} />
            </label>
            <label>
              2.º el día
              <Input type="number" min={2} max={60} value={rules.b2_day} disabled={!rules.b2_enabled} onChange={num("b2_day")} />
            </label>
            <label className="col-span-2 flex items-center gap-2">
              <Checkbox checked={rules.b2_enabled} onCheckedChange={(v) => setRules({ ...rules, b2_enabled: v === true })} />
              2.º seguimiento si sigue pendiente
            </label>
          </div>
          <MedallionImage
            path={rules.image_path}
            busy={busy}
            onUpload={(file) =>
              void act(async () => {
                const path = await uploadFollowUpImage(file);
                const next = { ...DEFAULT_RULES, ...(await saveRules({ ...rules, image_path: path })) };
                setRules(next);
              }, "Imagen del medallón guardada. Si cambias la imagen, la plantilla 1 de «Solo consultó» debe revisarse de nuevo.")
            }
          />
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
          {KINDS.map((k) => (
            <div key={k.kind} className="space-y-2 sm:col-span-2">
              <label className="block text-sm">
                {k.title} — es el texto exacto de su plantilla de Meta; si lo cambias, hay que enviarla otra vez a revisión
                <Textarea value={rules[k.msg]} onChange={(e) => setRules({ ...rules, [k.msg]: e.target.value })} rows={2} />
              </label>
              <TemplateStatus
                state={meta?.find((m) => m.kind === k.kind)}
                busy={busy}
                onSubmit={() =>
                  void act(async () => {
                    await saveRules(rules);
                    await sendTemplate({ data: { kind: k.kind, input: metaInputs(rules)[k.kind] } });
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
          Funciona solo, sin aprobar cada envío. «Listo para comprar» y «Cliente» no reciben mensajes automáticos: «Listo para comprar» crea una tarea de atención prioritaria y «Cliente» una tarea de seguimiento de entrega. Se aplaza si la conversación sigue activa o si pausas al contacto; se detiene si tomas el control, si pide no recibir mensajes, o si la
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
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Mostrar:</span>
          <Select value={wroteFilter} onValueChange={(v) => setWroteFilter(v as typeof wroteFilter)}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos ({older.length})</SelectItem>
              <SelectItem value="once">
                Escribió una sola vez ({older.filter((c) => wrote(c.id) <= 1).length})
              </SelectItem>
              <SelectItem value="several">
                Escribió varias veces ({older.filter((c) => wrote(c.id) > 1).length})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <ul className="mt-2 divide-y divide-border">
          {olderFiltered.map((c) => (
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
              <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                {wrote(c.id) <= 1 ? "Escribió una vez" : `Escribió ${wrote(c.id)} veces`}
              </span>
            </li>
          ))}
          {olderFiltered.length === 0 && <li className="py-2 text-sm text-muted-foreground">No hay.</li>}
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

function MedallionImage({ path, busy, onUpload }: { path: string; busy: boolean; onUpload: (f: File) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void followUpImageUrl(path).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [path]);
  return (
    <div className="flex items-center gap-3 text-sm sm:col-span-2">
      {url ? (
        <img src={url} alt="Medallón de la Sagrada Familia" className="size-20 rounded border border-border object-cover" />
      ) : (
        <div className="grid size-20 place-items-center rounded border border-dashed border-border text-xs text-muted-foreground">
          Sin imagen
        </div>
      )}
      <label className="space-y-1">
        <span className="block">Imagen del medallón (1.er seguimiento a quien no respondió) · JPG o PNG, máx. 5 MB</span>
        <Input
          type="file"
          accept="image/jpeg,image/png"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUpload(f);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}

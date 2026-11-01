import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Plus,
  RefreshCw,
  MessageCircle,
  History,
  CalendarDays,
  ArrowRight,
  Archive,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VoiceInput } from "@/components/valverde/VoiceInput";
import { crmApi, CrmSaveUncertainError } from "@/lib/crm/repo";
import {
  CRM_STAGES,
  CRM_SOURCES,
  CRM_PRIORITIES,
  CRM_CHANNELS,
  blankOpportunity,
  crmSummary,
  ecuadorToday,
  followUpMessage,
  followUpState,
  normalizeActivity,
  normalizeOpportunity,
  whatsappContact,
  type CrmApi,
  type CrmActivity,
  type CrmActivityInput,
  type CrmSaveRequest,
  type CrmStage,
  type Opportunity,
  type OpportunityDraft,
} from "@/lib/crm/model";

export type CrmClient = { id: string; name: string; phone: string; whatsapp: string; city: string };
const selectStyle =
  "min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const usd = (value: number | null) =>
  value === null
    ? "Por definir"
    : new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(value);
const dateText = (value: string | null) =>
  value ? value.split("-").reverse().join("/") : "Sin fecha";
const stageStyle: Record<CrmStage, string> = {
  Consulta: "border-stone-300 text-stone-600",
  Interesado: "border-sky-300 text-sky-800",
  "Cotización enviada": "border-violet-300 text-violet-800",
  "Reserva con abono": "border-amber-300 text-amber-800",
  "Venta confirmada": "border-emerald-300 text-emerald-800",
  "No concretado": "border-stone-300 text-stone-500",
};
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}
function StagePill({ stage }: { stage: CrmStage }) {
  return (
    <span className={"inline-flex rounded-full border px-2.5 py-1 text-xs " + stageStyle[stage]}>
      {stage}
    </span>
  );
}
type EditorSession = { id: string; previous: Opportunity | null };

export function CrmWorkspace({
  clients,
  api = crmApi,
  demonstration = false,
}: {
  clients: CrmClient[];
  api?: CrmApi;
  demonstration?: boolean;
}) {
  const [rows, setRows] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("Todas");
  const [followUp, setFollowUp] = useState("Activas");
  const [view, setView] = useState<"Seguimientos" | "Etapas">("Seguimientos");
  const [month, setMonth] = useState(ecuadorToday().slice(0, 7));
  const [editor, setEditor] = useState<EditorSession | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const next = await api.load();
      if (request === sequence.current) setRows(next);
    } catch (e) {
      if (request === sequence.current)
        setError(e instanceof Error ? e.message : "No se pudo cargar el CRM.");
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    const requests = sequence;
    void reload();
    return () => {
      requests.current++;
    };
  }, [reload]);
  const summary = useMemo(() => crmSummary(rows, month), [rows, month]);
  const filtered = useMemo(() => {
    const clean = (text: string) =>
      text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
    const needle = clean(query.trim());
    return rows
      .filter((row) => {
        if (followUp === "Archivadas" ? !row.archived : row.archived) return false;
        if (stage !== "Todas" && row.stage !== stage) return false;
        if (
          needle &&
          !clean(
            [row.contact_name, row.artwork, row.phone, row.city, row.ad_name].join(" "),
          ).includes(needle)
        )
          return false;
        const due = followUpState(row);
        if (followUp === "Hoy y vencidos" && due !== "Hoy" && due !== "Vencido") return false;
        if (followUp === "Próximos" && due !== "Próximo") return false;
        if (followUp === "Sin fecha" && due !== "Sin fecha") return false;
        return true;
      })
      .sort((a, b) => {
        const rank = { Alta: 0, Media: 1, Baja: 2 };
        return (
          (a.next_follow_up ?? "9999").localeCompare(b.next_follow_up ?? "9999") ||
          rank[a.priority] - rank[b.priority] ||
          b.created_at.localeCompare(a.created_at)
        );
      });
  }, [rows, query, stage, followUp]);
  const startEditor = (previous: Opportunity | null) => {
    if (uncertain) {
      setEditorOpen(true);
      return;
    }
    setEditor({ id: previous?.id ?? crypto.randomUUID(), previous });
    setEditorOpen(true);
  };
  const saved = (row: Opportunity) => {
    sequence.current++;
    setLoading(false);
    setRows((previous) => [row, ...previous.filter((x) => x.id !== row.id)]);
    setEditor(null);
    setEditorOpen(false);
    setUncertain(false);
    toast.success("Oportunidad guardada", { description: row.contact_name + " · " + row.artwork });
  };
  const selected = rows.find((x) => x.id === selectedId) ?? null;
  const card = (row: Opportunity) => {
    const due = followUpState(row);
    return (
      <button
        key={row.id}
        type="button"
        onClick={() => setSelectedId(row.id)}
        className="w-full min-w-0 rounded-xl border bg-card p-4 text-left shadow-sm transition hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="break-words font-semibold">{row.contact_name}</p>
          <span className="shrink-0 text-sm font-semibold">{usd(row.amount)}</span>
        </div>
        <p className="mt-1 break-words text-sm">{row.artwork}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {row.finish} · {row.source}
          {row.city ? " · " + row.city : ""}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StagePill stage={row.stage} />
          {row.priority === "Alta" && (
            <span className="text-xs font-medium text-amber-800">Prioridad alta</span>
          )}
        </div>
        {due && (
          <div
            className={
              "mt-3 rounded-lg px-3 py-2 text-sm " +
              (due === "Vencido" ? "bg-amber-50 text-amber-900" : "bg-muted/60")
            }
          >
            <p className="flex items-center gap-1.5 text-xs">
              <CalendarDays className="size-3.5" />
              {due} · {dateText(row.next_follow_up)}
            </p>
            <p className="mt-1 break-words">{row.next_action || "Definir el siguiente paso"}</p>
          </div>
        )}
        {row.archived && (
          <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
            <Archive className="size-3" />
            Archivada
          </p>
        )}
      </button>
    );
  };
  const unavailable = loading || !!error;
  return (
    <div className="space-y-5">
      {demonstration && (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950">
          <p className="font-semibold">Demostración · datos ficticios</p>
          <p className="mt-1 text-sm">
            Puedes probar el flujo. Los cambios de esta vista no se guardan en Valverde ni envían
            mensajes.
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Cada consulta tiene una obra, un próximo paso y una fecha. Las oportunidades se cuentan
          como venta únicamente al confirmar el pedido.
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Actualizar CRM"
            disabled={loading}
            onClick={() => void reload()}
          >
            <RefreshCw className={"size-4 " + (loading ? "animate-spin" : "")} />
          </Button>
          <Button onClick={() => startEditor(null)} disabled={unavailable}>
            <Plus className="size-4" />
            {uncertain ? "Retomar guardado" : "Nueva oportunidad"}
          </Button>
        </div>
      </div>
      {uncertain && !editorOpen && (
        <div role="status" className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm">
          Hay un guardado pendiente de confirmar.{" "}
          <Button size="sm" variant="outline" onClick={() => setEditorOpen(true)}>
            Retomar ficha
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          ["Oportunidades abiertas", summary.openCount],
          ["Valor en seguimiento", usd(summary.openValue)],
          ["Para hoy y vencidas", summary.dueCount],
          ["Ventas del mes elegido", usd(summary.wonValue)],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 break-words font-display text-2xl">{unavailable ? "—" : value}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
        <p>
          {unavailable
            ? "Comprobando datos…"
            : summary.wonCount +
              " ventas confirmadas en el mes · " +
              summary.unpriced +
              " oportunidades abiertas con importe por definir"}
          . Los abonos se referencian aquí; los cobros se registran en Proyectos.
        </p>
        <label className="flex items-center gap-2">
          Mes de cierres
          <Input
            aria-label="Mes de cierres"
            type="month"
            value={month}
            onChange={(e) => {
              if (/^\d{4}-\d{2}$/.test(e.target.value)) setMonth(e.target.value);
            }}
            className="h-9 w-40"
          />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          aria-label="Buscar oportunidades"
          placeholder="Nombre, teléfono, obra o anuncio"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Filtrar etapa"
          className={selectStyle}
          value={stage}
          onChange={(e) => setStage(e.target.value)}
        >
          <option value="Todas">Todas las etapas</option>
          {CRM_STAGES.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Filtrar seguimiento"
          className={selectStyle}
          value={followUp}
          onChange={(e) => setFollowUp(e.target.value)}
        >
          {["Activas", "Hoy y vencidos", "Próximos", "Sin fecha", "Archivadas"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {unavailable ? "—" : filtered.length} oportunidades en esta vista
        </p>
        <div aria-label="Vista del CRM" className="flex gap-2">
          {(["Seguimientos", "Etapas"] as const).map((x) => (
            <Button
              size="sm"
              key={x}
              variant={view === x ? "default" : "outline"}
              aria-pressed={view === x}
              onClick={() => setView(x)}
            >
              {x}
            </Button>
          ))}
        </div>
      </div>
      {loading ? (
        <p role="status" className="rounded-xl border p-6 text-sm">
          Cargando oportunidades…
        </p>
      ) : error ? (
        <div role="alert" className="space-y-3 rounded-xl border border-amber-400 bg-amber-50 p-5">
          <p className="text-sm">{error}</p>
          <Button variant="outline" onClick={() => void reload()}>
            Volver a comprobar
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center">
          <p className="font-display text-xl">
            {rows.length === 0
              ? "El próximo interesado ya puede tener seguimiento"
              : "Sin oportunidades con estos filtros"}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {rows.length === 0
              ? "Registra la consulta, la obra que busca y cuándo volverás a contactarlo."
              : "Prueba otra etapa, fecha o búsqueda."}
          </p>
          {rows.length === 0 && (
            <Button className="mt-4" onClick={() => startEditor(null)}>
              Registrar primera oportunidad
            </Button>
          )}
        </div>
      ) : view === "Etapas" ? (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {CRM_STAGES.filter((x) => stage === "Todas" || stage === x).map((x) => {
            const items = filtered.filter((row) => row.stage === x);
            return (
              <section key={x} aria-label={x} className="space-y-3 rounded-xl bg-muted/40 p-3">
                <h2 className="flex items-center justify-between gap-2 text-sm font-semibold">
                  {x}
                  <span className="rounded-full bg-background px-2 py-1 text-xs">
                    {items.length}
                  </span>
                </h2>
                {items.length ? (
                  items.map(card)
                ) : (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Sin oportunidades
                  </p>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-2">{filtered.map(card)}</div>
      )}
      <p className="text-xs text-muted-foreground">
        Las fechas se interpretan en hora de Ecuador. Los seguimientos de esta pantalla no envían
        notificaciones con la aplicación cerrada.
      </p>
      {editor && (
        <OpportunityEditor
          key={editor.id}
          session={editor}
          open={editorOpen}
          clients={clients}
          api={api}
          onSaved={saved}
          onUncertain={setUncertain}
          onClose={(retain) => {
            setEditorOpen(false);
            if (!retain) setEditor(null);
          }}
        />
      )}
      <OpportunityDetail
        row={selected}
        api={api}
        demonstration={demonstration}
        onClose={() => setSelectedId(null)}
        onEdit={(row) => {
          setSelectedId(null);
          startEditor(row);
        }}
      />
    </div>
  );
}

function OpportunityEditor({
  session,
  open,
  clients,
  api,
  onSaved,
  onClose,
  onUncertain,
}: {
  session: EditorSession;
  open: boolean;
  clients: CrmClient[];
  api: CrmApi;
  onSaved: (row: Opportunity) => void;
  onClose: (retain: boolean) => void;
  onUncertain: (value: boolean) => void;
}) {
  const [draft, setDraft] = useState<OpportunityDraft>(() =>
    session.previous
      ? { ...session.previous }
      : { ...blankOpportunity(), next_follow_up: ecuadorToday() },
  );
  const [activity, setActivity] = useState<CrmActivityInput>({
    channel: "WhatsApp",
    note: "",
    contacted_on: ecuadorToday(),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const sending = useRef(false);
  const [dictating, setDictating] = useState(false);
  const operation = useRef<{ fingerprint: string; request: CrmSaveRequest } | null>(null);
  const set = <K extends keyof OpportunityDraft>(key: K, value: OpportunityDraft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current || dictating) return;
    try {
      // Persist only writable fields, never owner ids or versions from a loaded row.
      const value = normalizeOpportunity(
        Object.fromEntries(
          Object.keys(blankOpportunity()).map((key) => [key, draft[key as keyof OpportunityDraft]]),
        ) as OpportunityDraft,
      );
      const log = normalizeActivity(activity);
      const fingerprint = JSON.stringify({ value, activity: log });
      if (!operation.current || operation.current.fingerprint !== fingerprint)
        operation.current = {
          fingerprint,
          request: {
            id: session.id,
            request_id: crypto.randomUUID(),
            expected_version: session.previous?.version ?? null,
            value,
            activity: log,
          },
        };
      sending.current = true;
      setBusy(true);
      setError("");
      const row = await api.save(operation.current.request);
      onUncertain(false);
      onSaved(row);
    } catch (e) {
      const unknown = e instanceof CrmSaveUncertainError;
      setUncertain(unknown);
      onUncertain(unknown);
      setError(e instanceof Error ? e.message : "No se pudo guardar la oportunidad.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const close = () => {
    if (!busy) onClose(uncertain);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{session.previous ? "Editar oportunidad" : "Nueva oportunidad"}</DialogTitle>
          <DialogDescription>
            Una obra por oportunidad. Guarda la información recibida y el siguiente paso.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-5">
          <fieldset disabled={busy || uncertain} className="space-y-5">
            <Field label="Vincular con un cliente existente (opcional)">
              <select
                className={selectStyle}
                value={draft.client_id ?? ""}
                onChange={(e) => {
                  const client = clients.find((x) => x.id === e.target.value);
                  setDraft((p) => ({
                    ...p,
                    client_id: client?.id ?? null,
                    ...(client
                      ? {
                          contact_name: client.name,
                          phone: client.whatsapp || client.phone,
                          city: client.city,
                        }
                      : {}),
                  }));
                }}
              >
                <option value="">Contacto nuevo o sin vincular</option>
                {clients.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre del contacto *">
                <Input
                  required
                  maxLength={160}
                  value={draft.contact_name}
                  onChange={(e) => set("contact_name", e.target.value)}
                />
              </Field>
              <Field label="Teléfono o WhatsApp">
                <Input
                  type="tel"
                  maxLength={40}
                  placeholder="099… o código de país"
                  value={draft.phone}
                  onChange={(e) => set("phone", e.target.value)}
                />
              </Field>
              <Field label="Ciudad">
                <Input
                  maxLength={160}
                  value={draft.city}
                  onChange={(e) => set("city", e.target.value)}
                />
              </Field>
              <Field label="Obra de interés *">
                <Input
                  required
                  maxLength={240}
                  placeholder="Ej.: medallón Sagrada Familia"
                  value={draft.artwork}
                  onChange={(e) => set("artwork", e.target.value)}
                />
              </Field>
              <Field label="Acabado">
                <Input
                  maxLength={240}
                  placeholder="Beige, pintado, por definir…"
                  value={draft.finish}
                  onChange={(e) => set("finish", e.target.value)}
                />
              </Field>
              <Field label="Valor total previsto ($)">
                <Input
                  type="number"
                  min="0"
                  max="100000000"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Por definir"
                  value={draft.amount ?? ""}
                  onChange={(e) =>
                    set("amount", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </Field>
              <Field label="Etapa">
                <select
                  className={selectStyle}
                  value={draft.stage}
                  onChange={(e) => set("stage", e.target.value as CrmStage)}
                >
                  {CRM_STAGES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Prioridad">
                <select
                  className={selectStyle}
                  value={draft.priority}
                  onChange={(e) => set("priority", e.target.value as OpportunityDraft["priority"])}
                >
                  {CRM_PRIORITIES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Origen del contacto">
                <select
                  className={selectStyle}
                  value={draft.source}
                  onChange={(e) => set("source", e.target.value as OpportunityDraft["source"])}
                >
                  {CRM_SOURCES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </Field>
              <Field label="Anuncio, feria o referencia">
                <Input
                  maxLength={240}
                  placeholder="Ej.: Sagrada Familia · noviembre"
                  value={draft.ad_name}
                  onChange={(e) => set("ad_name", e.target.value)}
                />
              </Field>
            </div>
            <section className="space-y-3 rounded-xl border bg-muted/30 p-4">
              <h3 className="text-sm font-semibold">Siguiente paso</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Qué vamos a hacer">
                  <Input
                    maxLength={1000}
                    placeholder="Enviar opciones, aclarar medidas, pedir respuesta…"
                    value={draft.next_action}
                    onChange={(e) => set("next_action", e.target.value)}
                  />
                </Field>
                <Field label="Fecha del próximo seguimiento">
                  <Input
                    type="date"
                    value={draft.next_follow_up ?? ""}
                    onChange={(e) => set("next_follow_up", e.target.value || null)}
                  />
                </Field>
                <Field label="Último contacto realizado">
                  <Input
                    type="date"
                    max={ecuadorToday()}
                    value={draft.last_contact_on ?? ""}
                    onChange={(e) => set("last_contact_on", e.target.value || null)}
                  />
                </Field>
              </div>
            </section>
            <details
              className="space-y-3 rounded-xl border p-4"
              open={
                draft.stage === "Reserva con abono" ||
                draft.stage === "Venta confirmada" ||
                draft.stage === "No concretado" ||
                draft.deposit_amount > 0
              }
            >
              <summary className="cursor-pointer text-sm font-semibold">
                Reserva y confirmación
              </summary>
              <p className="text-xs text-muted-foreground">
                Referencia para el seguimiento comercial. Registrar aquí un anticipo no crea otro
                pago ni cambia el flujo de caja.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Anticipo confirmado de referencia ($)">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={draft.deposit_amount}
                    onChange={(e) =>
                      set("deposit_amount", e.target.value === "" ? 0 : Number(e.target.value))
                    }
                  />
                </Field>
                <Field label="Fecha del anticipo">
                  <Input
                    type="date"
                    max={ecuadorToday()}
                    value={draft.deposit_on ?? ""}
                    onChange={(e) => set("deposit_on", e.target.value || null)}
                  />
                </Field>
              </div>
              <Field label="Cómo se confirmó el abono o el pedido">
                <Input
                  maxLength={2000}
                  placeholder="Ej.: referencia del pago o aceptación del cliente"
                  value={draft.confirmation_note}
                  onChange={(e) => set("confirmation_note", e.target.value)}
                />
              </Field>
              {draft.stage === "Venta confirmada" && (
                <Field label="Fecha de aceptación del pedido *">
                  <Input
                    type="date"
                    required
                    max={ecuadorToday()}
                    value={draft.closed_on ?? ""}
                    onChange={(e) => set("closed_on", e.target.value || null)}
                  />
                </Field>
              )}
              {draft.stage === "No concretado" && (
                <Field label="Motivo por el que no se concretó *">
                  <Input
                    required
                    maxLength={2000}
                    value={draft.lost_reason}
                    onChange={(e) => set("lost_reason", e.target.value)}
                  />
                </Field>
              )}
            </details>
            <Field label="Notas de esta oportunidad">
              <Textarea
                rows={3}
                maxLength={12000}
                value={draft.notes}
                onChange={(e) => set("notes", e.target.value)}
              />
            </Field>
            <VoiceInput
              label="Dictar notas de la oportunidad"
              disabled={busy || uncertain}
              onListeningChange={setDictating}
              onText={(text) =>
                setDraft((p) => ({ ...p, notes: [p.notes, text].filter(Boolean).join("\n") }))
              }
            />
            <details className="space-y-3 rounded-xl border p-4">
              <summary className="cursor-pointer text-sm font-semibold">
                Registrar una conversación (opcional)
              </summary>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Canal">
                  <select
                    className={selectStyle}
                    value={activity.channel}
                    onChange={(e) =>
                      setActivity((p) => ({
                        ...p,
                        channel: e.target.value as CrmActivityInput["channel"],
                      }))
                    }
                  >
                    {CRM_CHANNELS.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Fecha de la conversación">
                  <Input
                    type="date"
                    max={ecuadorToday()}
                    value={activity.contacted_on}
                    onChange={(e) => setActivity((p) => ({ ...p, contacted_on: e.target.value }))}
                  />
                </Field>
              </div>
              <Field label="Qué preguntó o qué acordaron">
                <Textarea
                  rows={2}
                  maxLength={4000}
                  value={activity.note}
                  onChange={(e) => setActivity((p) => ({ ...p, note: e.target.value }))}
                />
              </Field>
            </details>
            {session.previous && (
              <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={draft.archived}
                  onChange={(e) => set("archived", e.target.checked)}
                />
                <span>
                  Archivar esta oportunidad
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Se conserva el historial y se puede restaurar desde el filtro Archivadas.
                  </span>
                </span>
              </label>
            )}
          </fieldset>
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950"
            >
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              {uncertain ? "Conservar ficha para después" : "Cancelar"}
            </Button>
            <Button type="submit" disabled={busy || dictating}>
              {busy
                ? "Comprobando guardado…"
                : uncertain
                  ? "Reintentar guardado"
                  : "Guardar oportunidad"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function OpportunityDetail({
  row,
  api,
  demonstration,
  onClose,
  onEdit,
}: {
  row: Opportunity | null;
  api: CrmApi;
  demonstration: boolean;
  onClose: () => void;
  onEdit: (row: Opportunity) => void;
}) {
  const [history, setHistory] = useState<CrmActivity[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [historyBusy, setHistoryBusy] = useState(false);
  useEffect(() => {
    if (!row) return;
    let active = true;
    setHistory([]);
    setHistoryError("");
    setHistoryBusy(true);
    api
      .history(row.id)
      .then((value) => {
        if (active) setHistory(value);
      })
      .catch(() => {
        if (active) setHistoryError("No se pudo cargar el historial.");
      })
      .finally(() => {
        if (active) setHistoryBusy(false);
      });
    return () => {
      active = false;
    };
  }, [api, row]);
  const number = row ? whatsappContact(row.phone) : null;
  return (
    <Dialog
      open={!!row}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{row?.contact_name ?? "Oportunidad"}</DialogTitle>
          <DialogDescription>{row?.artwork}</DialogDescription>
        </DialogHeader>
        {row && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StagePill stage={row.stage} />
              <p className="font-display text-2xl">{usd(row.amount)}</p>
            </div>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              {[
                ["Acabado", row.finish],
                ["Ciudad", row.city || "Por indicar"],
                ["Origen", row.source],
                ["Anuncio o referencia", row.ad_name || "Por indicar"],
                ["Último contacto", dateText(row.last_contact_on)],
                ["Próximo seguimiento", dateText(row.next_follow_up)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-1 break-words">{value}</dd>
                </div>
              ))}
            </dl>
            {row.next_action && (
              <div className="rounded-xl bg-muted/60 p-4">
                <p className="flex items-center gap-2 text-xs font-medium">
                  <ArrowRight className="size-4" />
                  Próximo paso
                </p>
                <p className="mt-2 break-words text-sm">{row.next_action}</p>
              </div>
            )}
            {row.deposit_amount > 0 && (
              <p className="rounded-xl border p-3 text-sm">
                Anticipo de referencia: <strong>{usd(row.deposit_amount)}</strong> ·{" "}
                {dateText(row.deposit_on)}
                <span className="mt-1 block text-xs text-muted-foreground">
                  Es seguimiento comercial; consulta los cobros oficiales en Proyectos.
                </span>
              </p>
            )}
            {row.confirmation_note && (
              <p className="whitespace-pre-wrap break-words text-sm">
                <strong>Confirmación:</strong> {row.confirmation_note}
              </p>
            )}
            {row.lost_reason && (
              <p className="whitespace-pre-wrap break-words text-sm">
                <strong>Motivo:</strong> {row.lost_reason}
              </p>
            )}
            {row.notes && <p className="whitespace-pre-wrap break-words text-sm">{row.notes}</p>}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => onEdit(row)}>
                <Pencil className="size-4" />
                Editar y dar seguimiento
              </Button>
              {number &&
                (demonstration ? (
                  <Button disabled variant="outline">
                    <MessageCircle className="size-4" />
                    WhatsApp de prueba
                  </Button>
                ) : (
                  <Button asChild variant="outline">
                    <a
                      href={
                        "https://wa.me/" +
                        number +
                        "?text=" +
                        encodeURIComponent(followUpMessage(row))
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle className="size-4" />
                      Abrir WhatsApp
                    </a>
                  </Button>
                ))}
            </div>
            {!number && (
              <p className="text-xs text-muted-foreground">
                Agrega un número válido para abrir WhatsApp desde esta ficha.
              </p>
            )}
            <section className="border-t pt-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <History className="size-4" />
                Historial de la oportunidad
              </h3>
              {historyBusy ? (
                <p role="status" className="text-sm">
                  Cargando historial…
                </p>
              ) : historyError ? (
                <p role="alert" className="text-sm text-amber-800">
                  {historyError}
                </p>
              ) : history.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin actividades registradas.</p>
              ) : (
                <ol className="space-y-3">
                  {history.map((item) => (
                    <li key={item.id} className="border-l-2 border-border pl-3 text-sm">
                      <p className="text-xs text-muted-foreground">
                        {dateText(item.contacted_on ?? ecuadorToday(new Date(item.created_at)))} ·{" "}
                        {item.action}
                        {item.channel ? " · " + item.channel : ""}
                      </p>
                      <p className="mt-1">
                        {item.from_stage && item.from_stage !== item.to_stage
                          ? item.from_stage + " → "
                          : ""}
                        {item.to_stage}
                      </p>
                      {item.note && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                          {item.note}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              {history.length === 200 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Se muestran las últimas 200 actividades.
                </p>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

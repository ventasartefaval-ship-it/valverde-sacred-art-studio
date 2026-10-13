import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Check,
  ChevronRight,
  CircleHelp,
  Coins,
  Instagram,
  Link2,
  MessageSquare,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoiceInput } from "@/components/valverde/VoiceInput";
import {
  calculateBudgetProposal,
  formatAmount,
  getLocalAdvisorReply,
  summarizeCampaignBrief,
  type BudgetProposal,
  type BudgetProposalInput,
  type CampaignBrief,
} from "@/lib/meta-ads/advisor";

import { supabase } from "@/integrations/supabase/client";
import { metaAgentStatus, askMetaAgent } from "@/lib/meta-ads/agent.server";
import type { AgentSource } from "@/lib/meta-ads/runtime";

type View = "chat" | "brief" | "budget" | "connection";
type Message = {
  id: number;
  role: "user" | "assistant";
  text: string;
  source?: "manual" | "local" | "ai";
  sources?: AgentSource[];
  consultedAt?: string | null;
};

const EMPTY_BRIEF: CampaignBrief = {
  name: "",
  objective: "",
  audience: "",
  period: "",
  currency: "USD",
  spend: "",
  results: "",
  resultType: "",
  quality: "",
};
const EMPTY_BUDGET: BudgetProposalInput = {
  campaign: "",
  level: "campaign",
  currency: "USD",
  currentDaily: "",
  proposedDaily: "",
  days: "",
  reason: "",
  evaluation: "",
};
const SUGGESTIONS = [
  {
    icon: BarChart3,
    title: "Revisar una campaña",
    text: "Quiero revisar los resultados de una campaña y saber qué datos necesitas.",
  },
  {
    icon: Coins,
    title: "Valorar mi presupuesto",
    text: "¿Qué debería comprobar antes de aumentar el presupuesto de una campaña?",
  },
  {
    icon: MessageSquare,
    title: "Conseguir mejores contactos",
    text: "Quiero mejorar la calidad de los contactos de mis campañas.",
  },
  {
    icon: Instagram,
    title: "Mejorar mi Instagram",
    text: "Quiero revisar mi perfil, contenido y reels para atraer seguidores relevantes de forma orgánica.",
  },
];
const FIELD =
  "mt-1.5 w-full rounded-xl border border-border/80 bg-background px-3 py-2.5 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";

export function MetaAdsWorkspace() {
  const [view, setView] = useState<View>("chat");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [brief, setBrief] = useState<CampaignBrief>({ ...EMPTY_BRIEF });
  const [budget, setBudget] = useState<BudgetProposalInput>({
    ...EMPTY_BUDGET,
  });
  const [proposal, setProposal] = useState<BudgetProposal | null>(null);
  const [error, setError] = useState("");
  const [aiReady, setAiReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) return;
        const status = await metaAgentStatus({
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        if (active) setAiReady(status.aiReady);
      } catch {
        if (active) setAiReady(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (messages.length && view === "chat")
      endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages, view]);

  function changeView(next: View) {
    setError("");
    setView(next);
  }
  async function send(text = draft) {
    const cleaned = text.trim();
    if (!cleaned || cleaned.length > 4000 || pending.current) return;
    const history = [
      ...messages.slice(-11).map((m) => ({ role: m.role, content: m.text.slice(0, 4000) })),
      { role: "user" as const, content: cleaned },
    ];
    setMessages((old) => [...old, { id: nextId.current++, role: "user", text: cleaned }]);
    setDraft("");
    changeView("chat");
    if (!aiReady) {
      setMessages((old) => [
        ...old,
        {
          id: nextId.current++,
          role: "assistant",
          text: getLocalAdvisorReply(cleaned),
          source: "local",
        },
      ]);
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Inicia sesión para consultar el asesor.");
      const answer = await askMetaAgent({
        data: { messages: history },
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (!answer.available) {
        setAiReady(false);
        throw new Error("La IA no está habilitada. No se realizó una consulta al proveedor.");
      }
      setMessages((old) => [
        ...old,
        {
          id: nextId.current++,
          role: "assistant",
          text: answer.text,
          source: "ai",
          sources: answer.sources,
          consultedAt: answer.consultedAt,
        },
      ]);
    } catch {
      setError(
        "No se pudo obtener una respuesta de IA. No se reintentó automáticamente ni se modificaron campañas.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function addBrief() {
    const result = summarizeCampaignBrief(brief);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMessages((old) => [
      ...old,
      {
        id: nextId.current++,
        role: "user",
        text: `Revisar datos aportados de ${brief.name.trim()}.`,
      },
      {
        id: nextId.current++,
        role: "assistant",
        text: result.text,
        source: "manual",
      },
    ]);
    changeView("chat");
  }
  function calculate() {
    const result = calculateBudgetProposal(budget);
    if (!result.ok) {
      setError(result.error);
      setProposal(null);
      return;
    }
    setError("");
    setProposal(result.proposal);
  }
  function updateBudget(key: keyof BudgetProposalInput, value: string) {
    setBudget((old) => ({ ...old, [key]: value }));
    setProposal(null);
    setError("");
  }
  function newConversation() {
    if (pending.current) return;
    setMessages([]);
    setDraft("");
    setBrief({ ...EMPTY_BRIEF });
    setBudget({ ...EMPTY_BUDGET });
    setProposal(null);
    changeView("chat");
  }
  const toolItems = [
    { view: "brief" as const, icon: BarChart3, title: "Datos de campaña" },
    { view: "budget" as const, icon: Coins, title: "Proponer presupuesto" },
    { view: "connection" as const, icon: Link2, title: "Conexión" },
  ];

  return (
    <section
      className="flex min-h-[min(760px,85dvh)] w-full overflow-hidden rounded-2xl border border-border/70 bg-background shadow-sm"
      aria-label="Asistente de Meta Ads"
    >
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border/70 bg-muted/35 p-4 lg:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2 py-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold/20 text-primary">
            <Sparkles size={19} aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold">Valverde</p>
            <p className="text-[11px] text-muted-foreground">Meta e Instagram</p>
          </div>
        </div>
        <Button
          variant="outline"
          className="justify-start gap-2 rounded-xl bg-background"
          onClick={newConversation}
        >
          <Plus size={16} /> Nueva conversación
        </Button>
        <p className="mb-2 mt-7 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Esta sesión
        </p>
        <button
          type="button"
          onClick={() => changeView("chat")}
          className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${view === "chat" ? "bg-primary/10 font-medium text-primary" : "hover:bg-muted"}`}
        >
          <MessageSquare size={16} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Estrategia de Meta Ads</span>
        </button>
        <p className="mb-2 mt-7 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Herramientas
        </p>
        {toolItems.map(({ view: itemView, icon: Icon, title }) => (
          <button
            key={itemView}
            type="button"
            onClick={() => changeView(itemView)}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-3 text-left text-sm transition ${view === itemView ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
          >
            <Icon size={16} aria-hidden="true" />
            {title}
          </button>
        ))}
        <div className="mt-auto pt-10">
          <div className="rounded-xl border border-border/70 bg-background/80 p-3">
            <ShieldCheck size={17} className="mb-2 text-primary" aria-hidden="true" />
            <p className="text-xs font-medium">Tú apruebas los cambios</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Las propuestas no modifican campañas ni presupuestos.
            </p>
          </div>
          <p className="mt-3 px-1 text-[10px] leading-relaxed text-muted-foreground">
            Conversación temporal. No se guarda al salir o recargar.
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-4 sm:px-7">
          <div>
            <h2 className="text-base font-semibold">
              Meta Ads <span className="font-normal text-muted-foreground">/ Asistente</span>
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Facebook e Instagram: anuncios y crecimiento orgánico.
            </p>
          </div>
          <button
            type="button"
            onClick={() => changeView("connection")}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-xs font-medium"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
            Meta sin conectar
            <ChevronRight size={13} aria-hidden="true" />
          </button>
        </header>
        <nav
          className="flex flex-wrap gap-1.5 border-b border-border/60 px-4 py-2 lg:hidden"
          aria-label="Herramientas del asistente"
        >
          <button
            type="button"
            onClick={() => changeView("chat")}
            className={`rounded-lg px-2.5 py-2 text-xs ${view === "chat" ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
          >
            Conversación
          </button>
          {toolItems.map(({ view: itemView, title }) => (
            <button
              type="button"
              key={itemView}
              onClick={() => changeView(itemView)}
              className={`rounded-lg px-2.5 py-2 text-xs ${view === itemView ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
            >
              {title}
            </button>
          ))}
          <button
            type="button"
            aria-label="Nueva conversación temporal"
            className="ml-auto rounded-lg p-2 text-muted-foreground"
            onClick={newConversation}
          >
            <Plus size={16} />
          </button>
        </nav>

        {view === "chat" ? (
          <>
            <div className="flex-1 px-4 pb-5 pt-5 sm:px-8">
              {messages.length === 0 ? (
                <div className="mx-auto flex max-w-2xl flex-col items-center py-8 text-center sm:py-14">
                  <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-gold/40 bg-gold/15 text-primary">
                    <Sparkles size={27} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
                    Tu espacio de estrategia
                  </p>
                  <h3 className="text-2xl font-medium tracking-tight sm:text-3xl">
                    ¿Qué quieres mejorar
                    <br className="hidden sm:block" /> en tus campañas o Instagram?
                  </h3>
                  <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
                    Organiza tus datos y prepara propuestas de presupuesto para decidir con
                    claridad.
                  </p>
                  <div className="mt-8 grid w-full gap-3 text-left sm:grid-cols-2">
                    {SUGGESTIONS.map(({ icon: Icon, title, text }) => (
                      <button
                        type="button"
                        key={title}
                        onClick={() => send(text)}
                        className="group rounded-2xl border border-border/80 bg-muted/15 p-4 text-left transition hover:border-primary/40 hover:bg-primary/5"
                      >
                        <Icon
                          size={19}
                          className="mb-5 text-primary"
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                        <p className="text-sm font-medium leading-snug">{title}</p>
                        <ChevronRight
                          size={14}
                          className="mt-3 text-muted-foreground transition group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                  <div className="mt-6 max-w-xl rounded-xl bg-muted/45 px-4 py-3 text-left text-xs leading-relaxed text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {aiReady
                        ? "Disponible ahora: asesor de IA y cálculos con tus datos."
                        : "Disponible ahora: guía local y cálculos con tus datos."}
                    </span>{" "}
                    {aiReady
                      ? "La IA analiza lo que compartas. Meta e Instagram siguen sin conectar; no lee cuentas ni aplica cambios. Las fuentes consultadas aparecen junto a cada respuesta."
                      : "Las respuestas siguen pautas preparadas. Falta activar el modelo de IA y conectar Meta e Instagram; no lee cuentas ni aplica cambios. Las fuentes actuales no se verifican en vivo."}
                  </div>
                </div>
              ) : (
                <div
                  className="mx-auto max-w-3xl space-y-7"
                  role="log"
                  aria-label="Conversación con el asistente"
                  aria-live="polite"
                  aria-relevant="additions"
                >
                  {messages.map((message) => (
                    <div
                      key={message.id}
                      className={`flex ${message.role === "user" ? "justify-end" : "items-start gap-3"}`}
                    >
                      {message.role === "assistant" && (
                        <div className="mt-1 hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex">
                          <Sparkles size={16} aria-hidden="true" />
                        </div>
                      )}
                      <div
                        className={
                          message.role === "user"
                            ? "max-w-[90%] rounded-2xl rounded-br-md bg-muted px-4 py-3"
                            : "min-w-0 flex-1"
                        }
                      >
                        <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                          {message.role === "user"
                            ? "Tú"
                            : message.source === "ai"
                              ? "Asesor de IA · Meta sin conectar"
                              : message.source === "manual"
                                ? "Guía local · Datos aportados por ti"
                                : "Guía local · Orientación sin datos conectados"}
                        </p>
                        <p className="whitespace-pre-wrap break-words text-sm leading-7">
                          {message.text}
                        </p>
                        {!!message.sources?.length && (
                          <div className="mt-3 space-y-1 text-xs">
                            <p>
                              Fuentes oficiales consultadas
                              {message.consultedAt
                                ? ` el ${new Date(message.consultedAt).toLocaleDateString("es-EC")}`
                                : ""}
                              :
                            </p>
                            {message.sources.map((source) => (
                              <a
                                key={source.url}
                                href={source.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block break-words text-primary underline"
                              >
                                {source.title}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {busy && (
                    <p className="text-sm text-muted-foreground" role="status">
                      Preparando respuesta…
                    </p>
                  )}
                  <div ref={endRef} />
                </div>
              )}
            </div>
            <div className="sticky bottom-0 mt-auto bg-background px-4 pb-4 pt-3 sm:px-8">
              <form
                className="mx-auto max-w-3xl rounded-2xl border border-border bg-muted/15 p-3 shadow-sm"
                onSubmit={(event) => {
                  event.preventDefault();
                  send();
                }}
              >
                <label htmlFor="meta-ads-message" className="sr-only">
                  Escribe a tu asistente de Meta Ads
                </label>
                <textarea
                  ref={composerRef}
                  id="meta-ads-message"
                  value={draft}
                  maxLength={4000}
                  rows={2}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      send();
                    }
                  }}
                  placeholder="Cuéntame tu objetivo o comparte datos de tu campaña…"
                  className="w-full resize-y bg-transparent px-1 py-1 text-sm leading-6 outline-none placeholder:text-muted-foreground/80"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="[&_button]:h-9 [&_button]:rounded-xl [&_button]:bg-transparent [&_button]:px-2 [&_button]:text-xs [&_button]:text-muted-foreground [&_button]:shadow-none [&_button:hover]:bg-muted [&_svg]:h-4 [&_svg]:w-4">
                    <VoiceInput
                      onText={(text) => {
                        setDraft((old) => `${old}${old.trim() ? " " : ""}${text}`.slice(0, 4000));
                        composerRef.current?.focus();
                      }}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="hidden text-[10px] text-muted-foreground sm:block">
                      {aiReady
                        ? "Asesor de IA · sesión temporal"
                        : "Orientación local · sesión temporal"}
                    </span>
                    <button
                      type="submit"
                      disabled={busy || !draft.trim()}
                      aria-label="Enviar mensaje"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground transition hover:opacity-90 disabled:opacity-30"
                    >
                      <ArrowUp size={18} />
                    </button>
                  </div>
                </div>
              </form>
              {error && (
                <p role="alert" className="mx-auto max-w-3xl py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
              <p className="mx-auto mt-2 max-w-3xl text-center text-[10px] leading-relaxed text-muted-foreground">
                Sin acceso a Meta ni ejecución de cambios. Revisa las propuestas antes de decidir.
              </p>
            </div>
          </>
        ) : (
          <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
            <button
              type="button"
              className="mb-6 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => changeView("chat")}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Volver a la conversación
            </button>
            {view === "brief" && (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
                  Datos aportados por ti
                </p>
                <h3 className="mt-2 text-2xl font-medium tracking-tight">
                  Conoce tu punto de partida
                </h3>
                <p className="mb-6 mt-3 text-sm leading-relaxed text-muted-foreground">
                  Copia los datos reales del mismo período. Deja vacíos los que no tengas: no se
                  interpretarán como cero.
                </p>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    addBrief();
                  }}
                  className="space-y-4"
                >
                  <label className="block text-xs font-medium">
                    Nombre de la campaña *
                    <input
                      className={FIELD}
                      value={brief.name}
                      maxLength={150}
                      required
                      onChange={(event) => setBrief({ ...brief, name: event.target.value })}
                    />
                  </label>
                  <label className="block text-xs font-medium">
                    Objetivo comercial *
                    <input
                      className={FIELD}
                      value={brief.objective}
                      maxLength={300}
                      placeholder="Qué resultado necesitas para el negocio"
                      required
                      onChange={(event) => setBrief({ ...brief, objective: event.target.value })}
                    />
                  </label>
                  <label className="block text-xs font-medium">
                    Público y zona
                    <input
                      className={FIELD}
                      value={brief.audience}
                      maxLength={300}
                      onChange={(event) => setBrief({ ...brief, audience: event.target.value })}
                    />
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs font-medium">
                      Período de los datos *
                      <input
                        className={FIELD}
                        value={brief.period}
                        maxLength={100}
                        required
                        placeholder="Fecha inicial y final"
                        onChange={(event) => setBrief({ ...brief, period: event.target.value })}
                      />
                    </label>
                    <label className="block text-xs font-medium">
                      Moneda *
                      <input
                        className={`${FIELD} uppercase`}
                        value={brief.currency}
                        required
                        maxLength={3}
                        onChange={(event) =>
                          setBrief({
                            ...brief,
                            currency: event.target.value.toUpperCase(),
                          })
                        }
                      />
                    </label>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs font-medium">
                      Gasto total del período
                      <input
                        className={FIELD}
                        inputMode="decimal"
                        value={brief.spend}
                        maxLength={12}
                        placeholder="Sin separadores de miles"
                        onChange={(event) => setBrief({ ...brief, spend: event.target.value })}
                      />
                    </label>
                    <label className="block text-xs font-medium">
                      Cantidad de resultados
                      <input
                        className={FIELD}
                        inputMode="numeric"
                        value={brief.results}
                        maxLength={10}
                        onChange={(event) => setBrief({ ...brief, results: event.target.value })}
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-medium">
                    Qué resultado estás contando
                    <input
                      className={FIELD}
                      value={brief.resultType}
                      maxLength={100}
                      placeholder="Conversaciones, contactos, compras…"
                      onChange={(event) => setBrief({ ...brief, resultType: event.target.value })}
                    />
                  </label>
                  <label className="block text-xs font-medium">
                    Calidad de los contactos y ventas atribuibles
                    <textarea
                      className={FIELD}
                      value={brief.quality}
                      maxLength={1000}
                      rows={3}
                      placeholder="Qué sabes sobre la calidad y las ventas, sin suponer atribución"
                      onChange={(event) => setBrief({ ...brief, quality: event.target.value })}
                    />
                  </label>
                  {error && (
                    <p
                      role="alert"
                      className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
                    >
                      {error}
                    </p>
                  )}
                  <Button type="submit" className="rounded-xl">
                    Organizar datos en la conversación
                  </Button>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Se calcula el costo por resultado cuando corresponde. No se verifican datos en
                    Meta ni se guardan al salir.
                  </p>
                </form>
              </>
            )}
            {view === "budget" && (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
                  Planificación, con tu aprobación
                </p>
                <h3 className="mt-2 text-2xl font-medium tracking-tight">Prepara una propuesta</h3>
                <p className="mb-6 mt-3 text-sm leading-relaxed text-muted-foreground">
                  Introduce los valores que quieres evaluar. La calculadora muestra su impacto; no
                  recomienda ni aplica un aumento por sí sola.
                </p>
                <form
                  className="space-y-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    calculate();
                  }}
                >
                  <label className="block text-xs font-medium">
                    Campaña o conjunto de anuncios *
                    <input
                      className={FIELD}
                      required
                      maxLength={150}
                      value={budget.campaign}
                      onChange={(event) => updateBudget("campaign", event.target.value)}
                    />
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs font-medium">
                      Nivel del presupuesto
                      <select
                        className={FIELD}
                        value={budget.level}
                        onChange={(event) => updateBudget("level", event.target.value)}
                      >
                        <option value="campaign">Campaña</option>
                        <option value="adset">Conjunto de anuncios</option>
                      </select>
                    </label>
                    <label className="block text-xs font-medium">
                      Moneda *
                      <input
                        className={`${FIELD} uppercase`}
                        required
                        maxLength={3}
                        value={budget.currency}
                        onChange={(event) =>
                          updateBudget("currency", event.target.value.toUpperCase())
                        }
                      />
                    </label>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs font-medium">
                      Presupuesto diario actual *
                      <input
                        className={FIELD}
                        required
                        inputMode="decimal"
                        maxLength={12}
                        value={budget.currentDaily}
                        onChange={(event) => updateBudget("currentDaily", event.target.value)}
                      />
                    </label>
                    <label className="block text-xs font-medium">
                      Presupuesto diario propuesto *
                      <input
                        className={FIELD}
                        required
                        inputMode="decimal"
                        maxLength={12}
                        value={budget.proposedDaily}
                        onChange={(event) => updateBudget("proposedDaily", event.target.value)}
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-medium">
                    Duración de la comparación en días *
                    <input
                      className={FIELD}
                      required
                      inputMode="numeric"
                      maxLength={3}
                      value={budget.days}
                      placeholder="De 1 a 365"
                      onChange={(event) => updateBudget("days", event.target.value)}
                    />
                  </label>
                  <label className="block text-xs font-medium">
                    Motivo y evidencia del cambio *
                    <textarea
                      className={FIELD}
                      required
                      maxLength={1000}
                      rows={2}
                      value={budget.reason}
                      onChange={(event) => updateBudget("reason", event.target.value)}
                    />
                  </label>
                  <label className="block text-xs font-medium">
                    Cuándo mantenerlo o revertirlo *
                    <textarea
                      className={FIELD}
                      required
                      maxLength={1000}
                      rows={2}
                      placeholder="Métrica, límite aceptable y fecha de revisión"
                      value={budget.evaluation}
                      onChange={(event) => updateBudget("evaluation", event.target.value)}
                    />
                  </label>
                  {error && (
                    <p
                      role="alert"
                      className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
                    >
                      {error}
                    </p>
                  )}
                  <Button type="submit" className="rounded-xl">
                    Calcular propuesta
                  </Button>
                </form>
                {proposal && (
                  <div
                    className="mt-7 rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:p-6"
                    role="status"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                          Propuesta preparada
                        </p>
                        <h4 className="mt-1 break-words text-lg font-medium">
                          {proposal.campaign}
                        </h4>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {proposal.level === "campaign" ? "Campaña" : "Conjunto de anuncios"} ·{" "}
                          {proposal.days} días
                        </p>
                      </div>
                      <span className="rounded-full border border-primary/20 bg-background px-3 py-1 text-[11px]">
                        Pendiente de aprobación
                      </span>
                    </div>
                    <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-muted-foreground">Actual por día</dt>
                        <dd className="mt-1 font-medium">
                          {formatAmount(proposal.currentDaily, proposal.currency)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Propuesto por día</dt>
                        <dd className="mt-1 font-medium">
                          {formatAmount(proposal.proposedDaily, proposal.currency)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Diferencia diaria</dt>
                        <dd className="mt-1 font-medium">
                          {proposal.dailyDifference > 0 ? "+" : ""}
                          {formatAmount(proposal.dailyDifference, proposal.currency)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          {proposal.totalDifference < 0
                            ? "Ahorro estimado del período"
                            : proposal.totalDifference > 0
                              ? "Gasto adicional estimado del período"
                              : "Diferencia del período"}
                        </dt>
                        <dd className="mt-1 font-medium">
                          {formatAmount(Math.abs(proposal.totalDifference), proposal.currency)}
                        </dd>
                      </div>
                      <div className="border-t border-primary/15 pt-3 sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">
                          Total aritmético propuesto para {proposal.days} días
                        </dt>
                        <dd className="mt-1 text-xl font-medium">
                          {formatAmount(proposal.proposedTotal, proposal.currency)}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-4 whitespace-pre-wrap break-words text-sm">
                      <strong>Motivo:</strong> {proposal.reason}
                    </p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                      <strong>Evaluación:</strong> {proposal.evaluation}
                    </p>
                    <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                      Estimación aritmética: presupuesto diario × días. No equivale a un gasto real,
                      saldo o límite de cuenta. No se ha enviado ni aprobado ningún cambio. Para
                      aplicarlo falta conectar Meta y verificar los permisos.
                    </p>
                  </div>
                )}
              </>
            )}
            {view === "connection" && (
              <>
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gold/20 text-primary">
                  <Link2 size={23} aria-hidden="true" />
                </div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
                  Estado real
                </p>
                <h3 className="mt-2 text-2xl font-medium tracking-tight">
                  Meta todavía no está conectado
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  Este espacio ya permite organizar datos y calcular propuestas. Para analizar
                  campañas automáticamente y ejecutar cambios aprobados, falta completar y comprobar
                  la integración.
                </p>
                <div className="my-6 space-y-3">
                  <div className="flex gap-3 rounded-xl border border-border p-4">
                    <Check className="mt-0.5 shrink-0 text-primary" size={17} aria-hidden="true" />
                    <div>
                      <p className="text-sm font-medium">Disponible ahora</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Conversación con pautas locales, dictado si tu navegador lo admite, datos
                        manuales y simulación de presupuestos.
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3 rounded-xl border border-border p-4">
                    <X
                      className="mt-0.5 shrink-0 text-muted-foreground"
                      size={17}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium">Pendiente</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {aiReady
                          ? "Conexión autorizada a Meta e Instagram,"
                          : "Modelo de IA, conexión autorizada a Meta e Instagram,"}
                        lectura real de campañas y ejecución verificable. También falta la consulta
                        verificada de fuentes oficiales actuales. No existe seguimiento automático
                        ni programación activa.
                      </p>
                    </div>
                  </div>
                </div>
                <h4 className="mb-3 text-sm font-semibold">
                  Qué se comprobará antes de activar el agente
                </h4>
                <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-muted-foreground">
                  <li>
                    Elegir una integración compatible y explicar sus funciones y cualquier costo
                    antes de contratarla.
                  </li>
                  <li>
                    Autorizar la cuenta publicitaria con el proveedor oficial, sin escribir
                    contraseñas ni tokens en el chat.
                  </li>
                  <li>
                    Comprobar la cuenta, moneda, permisos y campañas existentes con una consulta que
                    no genere gasto.
                  </li>
                  <li>
                    Configurar la revisión, aprobación y verificación de cada cambio antes de
                    habilitar su ejecución.
                  </li>
                  <li>
                    Verificar fuentes oficiales vigentes antes de aconsejar sobre normas, funciones
                    o recomendaciones que puedan haber cambiado.
                  </li>
                </ol>
                <div className="mt-6 flex gap-2 rounded-xl bg-muted/50 p-4 text-xs leading-relaxed text-muted-foreground">
                  <CircleHelp size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <p>
                    No necesitas volver a crear campañas para preparar este espacio. No hay ninguna
                    suscripción nueva, recarga ni cambio de presupuesto realizado desde aquí.
                  </p>
                </div>
              </>
            )}
          </main>
        )}
      </div>
    </section>
  );
}

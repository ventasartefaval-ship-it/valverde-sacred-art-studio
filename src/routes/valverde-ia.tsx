import { expandFinancialFollowup, isFinancialFollowup } from "@/lib/valverde/financial";
import type { StoreData } from "@/lib/supabase-repo";
import { EvidenceResult } from "@/components/valverde/EvidenceResult";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { loadAll } from "@/lib/supabase-repo";
import { useStore } from "@/lib/store";
import {
  answerQuestion,
  resolveQueryScope,
  QUESTIONS,
  type Answer,
} from "@/lib/valverde/assistant";
import { tallerEvidence } from "@/lib/valverde/taller";
import { useKnowledge } from "@/lib/valverde/use-knowledge";
import { loadKnowledge } from "@/lib/valverde/knowledge-repo";
import emblema from "@/assets/valverde-ia-emblema.png";

export const Route = createFileRoute("/valverde-ia")({
  head: () => ({
    meta: [
      { title: "Valverde IA · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Consulta los registros del taller y el conocimiento validado de Cerebro Valverde con sus fuentes.",
      },
    ],
  }),
  component: ValverdePage,
});
function ValverdePage() {
  const { authed, userEmail } = useStore();
  return (
    <AppShell
      title="Valverde IA"
      subtitle="Asistente de consulta del taller"
      actions={
        <Button asChild variant="outline" size="sm">
          <Link to="/cerebro-valverde">Cerebro Valverde</Link>
        </Button>
      }
    >
      {authed && <ValverdeChat key={userEmail} />}
    </AppShell>
  );
}
interface Exchange {
  id: string;
  question: string;
  answer: Answer;
  scope: "taller" | "cerebro";
  at: string;
}
function ValverdeChat() {
  const store = useStore();
  const brain = useKnowledge();
  const [scope, setScope] = useState<"taller" | "cerebro">("taller");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Exchange[]>([]);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const loading = scope === "taller" ? store.loading : brain.loading;
  const error = scope === "taller" ? store.loadError : brain.error;
  const inFlight = useRef(false);
  const [querying, setQuerying] = useState(false);
  async function send(question: string) {
    if (!question.trim() || inFlight.current || loading) return;
    inFlight.current = true;
    setQuerying(true);
    const previousFinancialQuery = messages.at(-1)?.answer.financialQuery;
    const effectiveQuestion = previousFinancialQuery
      ? question
      : expandFinancialFollowup(question, messages.at(-1)?.question);
    const queryScope =
      previousFinancialQuery && isFinancialFollowup(question)
        ? "taller"
        : resolveQueryScope(effectiveQuestion, scope);
    let financialData: StoreData | undefined;
    let records: ReturnType<typeof tallerEvidence> = [];
    let knowledge = brain.entries;
    let queryError = error;
    if (queryScope === "taller") {
      try {
        financialData = await loadAll();
        records = tallerEvidence(financialData, today);
        queryError = null;
      } catch {
        queryError = "No se pudieron consultar los registros actuales.";
      }
    }
    if (queryScope === "cerebro") {
      try {
        knowledge = await loadKnowledge(true);
        queryError = null;
      } catch {
        knowledge = [];
        queryError = "No se pudo comprobar el conocimiento validado.";
      }
    }
    const answer = answerQuestion(effectiveQuestion, {
      financialData,
      previousFinancialQuery,
      today,
      scope: queryScope,
      records,
      knowledge,
      loading: false,
      error: queryError,
    });
    setMessages((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        question: effectiveQuestion.trim(),
        answer,
        scope: queryScope,
        at: new Date().toLocaleString("es-EC"),
      },
    ]);
    setInput("");
    inFlight.current = false;
    setQuerying(false);
  }
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="rounded-sm border p-4">
        <p className="text-sm">
          Consulte vendedores, comisiones, pagos, proyectos y cuentas pendientes en Datos del
          taller. Cada consulta lee los registros actuales de su cuenta, sin modificarlos. Cerebro
          Valverde consulta únicamente conocimientos validados. Las preguntas sobre saldos y
          operaciones se dirigen automáticamente a Datos del taller. Las conversaciones son
          temporales.
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Fuente de consulta">
          <Button
            variant={scope === "taller" ? "default" : "outline"}
            aria-pressed={scope === "taller"}
            disabled={querying}
            onClick={() => setScope("taller")}
          >
            Datos del taller
          </Button>
          <Button
            variant={scope === "cerebro" ? "default" : "outline"}
            aria-pressed={scope === "cerebro"}
            disabled={querying}
            onClick={() => setScope("cerebro")}
          >
            Cerebro Valverde
          </Button>
          <Button
            variant="ghost"
            disabled={loading || querying}
            onClick={() => void (scope === "taller" ? store.refresh() : brain.refresh())}
          >
            Actualizar fuente
          </Button>
        </div>
        {loading && (
          <p role="status" className="mt-3 text-sm">
            Cargando la fuente seleccionada…
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <Conversation className="h-[50vh] min-h-72 flex-none rounded-sm border">
        <ConversationContent className="p-4">
          {!messages.length && (
            <div className="py-8 text-center">
              <img src={emblema} alt="Emblema de Valverde IA" className="mx-auto size-20" />
              <h2 className="mt-4 text-2xl">Valverde IA</h2>
              <p className="mt-3 text-sm text-muted-foreground">
                Busque una obra por nombre o código, utilice una consulta sugerida o consulte un
                tema en Cerebro Valverde. Cuando falte respaldo, se lo indicaré.
              </p>
            </div>
          )}
          {messages.map((m) => (
            <article key={m.id} className="min-w-0 space-y-3 border-b pb-6">
              <p className="ml-6 whitespace-pre-wrap rounded-sm bg-accent p-3">{m.question}</p>
              <p className="text-xs text-muted-foreground">
                {m.scope === "taller" ? "Datos del taller" : "Cerebro Valverde"} · Consultado:{" "}
                {m.at}
              </p>
              <p className="text-sm" role="status">
                {m.answer.text}
              </p>
              {m.answer.sources.map((s) => (
                <section key={s.id} className="min-w-0 space-y-2 rounded-sm border p-3">
                  <p className="text-xs text-muted-foreground">{s.module}</p>
                  <h3 className="font-semibold">{s.title}</h3>
                  <EvidenceResult source={s} />
                  <a href={s.href} className="text-sm text-gold underline">
                    Consultar fuente
                  </a>
                </section>
              ))}
            </article>
          ))}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="flex flex-wrap gap-2">
        {(scope === "taller"
          ? QUESTIONS
          : ["Procedimiento de resina", "Errores de policromía", "Reglas de precios"]
        ).map((q) => (
          <Button
            key={q}
            size="sm"
            variant="outline"
            className="h-auto whitespace-normal"
            disabled={loading || !!error || querying}
            onClick={() => send(q)}
          >
            {q}
          </Button>
        ))}
      </div>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <label htmlFor="valverde-question" className="text-sm">
          {scope === "taller" ? "Nombre, código o consulta del taller" : "Tema que desea consultar"}
        </label>
        <Textarea
          id="valverde-question"
          value={input}
          disabled={querying}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            scope === "taller"
              ? "Ej.: ¿Cuánto debo a Chiara en comisiones?"
              : "Ej.: reparación de burbujas en resina"
          }
        />
        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={!messages.length || querying}
            onClick={() => setMessages([])}
          >
            Limpiar conversación
          </Button>
          <Button type="submit" disabled={!input.trim() || loading || !!error || querying}>
            {querying ? "Consultando…" : "Consultar"}
          </Button>
        </div>
      </form>
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { AppShell } from "@/components/AppShell";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Button } from "@/components/ui/button";
import { currency, longDate } from "@/lib/format";
import { projectBalance, projectExpenses, useStore } from "@/lib/store";
import emblema from "@/assets/valverde-ia-emblema.png";

export const Route = createFileRoute("/valverde-ia")({
  head: () => ({
    meta: [
      { title: "Valverde IA · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Asistente del taller Valverde Sacrum para consultar cobros pendientes, entregas del mes y gastos por obra.",
      },
      { property: "og:title", content: "Valverde IA · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Asistente conversacional del taller de arte sacro contemporáneo.",
      },
    ],
  }),
  component: ValverdeIA,
});

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const CHIPS = [
  "¿Cuáles son los cobros pendientes de esta semana?",
  "¿Qué proyectos tienen fecha de entrega este mes?",
  "¿Cuánto he gastado en cada obra?",
  "¿A qué clientes debo dar seguimiento hoy?",
  "¿Cuál es la ganancia real por proyecto?",
];

function ValverdeIA() {
  const { clients, projects, expenses } = useStore();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"ready" | "submitted">("ready");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const focusInput = useCallback(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    focusInput();
  }, [focusInput]);

  const answer = useCallback(
    (question: string) => {
      const q = question.toLowerCase();
      const month = new Date().toISOString().slice(0, 7);
      const today = new Date().toISOString().slice(0, 10);

      if (q.includes("cobro") || q.includes("cobrar") || q.includes("saldo")) {
        const pend = projects.filter((p) => projectBalance(p) > 0);
        const total = pend.reduce((s, p) => s + projectBalance(p), 0);
        return [
          `Hay **${pend.length} obras con saldo pendiente**, por un total de **${currency(total)}**:`,
          "",
          ...pend.map((p) => {
            const c = clients.find((x) => x.id === p.clientId);
            return `- ${p.name} — ${currency(projectBalance(p))} · ${c?.organization ?? "sin cliente"} (entrega ${longDate(p.dueDate)})`;
          }),
          "",
          "Sugerencia: priorice las obras en estado *Listo para entrega*, donde el cobro del saldo suele coincidir con la entrega.",
        ].join("\n");
      }

      if (q.includes("entrega") || q.includes("mes") || q.includes("fecha")) {
        const due = projects.filter((p) => p.dueDate.slice(0, 7) === month);
        if (due.length === 0)
          return "Este mes no hay entregas programadas. La próxima entrega prevista está fuera del mes en curso.";
        return [
          `Este mes tiene **${due.length} entregas previstas**:`,
          "",
          ...due.map((p) => `- ${p.name} — ${longDate(p.dueDate)} · estado: ${p.status}`),
        ].join("\n");
      }

      if (q.includes("gast") || q.includes("ganancia") || q.includes("rentab")) {
        return [
          "Resumen de gastos y ganancia real por obra:",
          "",
          ...projects.map((p) => {
            const spent = projectExpenses(expenses, p.id);
            return `- ${p.name}: gastos ${currency(spent)} · ganancia real ${currency(p.price - spent)}`;
          }),
          "",
          `Gasto total registrado en el taller: **${currency(expenses.reduce((s, e) => s + e.amount, 0))}**.`,
        ].join("\n");
      }

      if (q.includes("seguimiento") || q.includes("cliente") || q.includes("hoy")) {
        const list = clients.filter((c) => c.nextFollowUp === today);
        if (list.length === 0)
          return "Hoy no tiene seguimientos programados. El próximo contacto sugerido aparece en la ficha de cada cliente.";
        return [
          `Tiene **${list.length} seguimientos para hoy**:`,
          "",
          ...list.map(
            (c) =>
              `- ${c.name} (${c.organization}, ${c.city}) · interés: ${c.interest} · estado: ${c.stage}`,
          ),
          "",
          "Puede escribirles directamente desde la sección Clientes con el botón de WhatsApp.",
        ].join("\n");
      }

      const receivable = projects.reduce((s, p) => s + projectBalance(p), 0);
      return [
        "Puedo ayudarle con el estado del taller. Hoy tiene:",
        "",
        `- ${projects.filter((p) => p.status !== "Entregado").length} obras activas`,
        `- ${currency(receivable)} por cobrar`,
        `- ${clients.length} clientes registrados`,
        "",
        "Pregúnteme por cobros pendientes, entregas del mes, gastos por obra o seguimientos del día.",
      ].join("\n");
    },
    [clients, projects, expenses],
  );

  const send = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text: clean };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setStatus("submitted");
      window.setTimeout(() => {
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: "assistant", text: answer(clean) },
        ]);
        setStatus("ready");
        focusInput();
      }, 900);
    },
    [answer, focusInput],
  );

  return (
    <AppShell title="Valverde IA" subtitle="Asistente del taller de arte sacro">
      <div className="mx-auto flex h-[calc(100vh-13rem)] max-w-3xl flex-col lg:h-[calc(100vh-11rem)]">
        <Conversation className="flex-1">
          <ConversationContent className="px-0">
            {messages.length === 0 && (
              <div className="flex flex-col items-center py-10 text-center">
                <img
                  src={emblema}
                  alt="Emblema de Valverde IA"
                  width={816}
                  height={816}
                  className="size-20"
                />
                <h2 className="font-display mt-5 text-2xl">Valverde IA</h2>
                <div className="gold-rule mt-4 w-24" />
                <p className="mt-4 max-w-md text-sm text-muted-foreground">
                  Consulte el estado del taller: clientes, obras, cobros y gastos. Esta es una
                  versión de demostración con los datos actuales de la aplicación.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <Message from={m.role} key={m.id}>
                <MessageContent>
                  <MessageResponse>{m.text}</MessageResponse>
                </MessageContent>
              </Message>
            ))}

            {status === "submitted" && (
              <Message from="assistant">
                <MessageContent>
                  <Shimmer>Consultando el taller...</Shimmer>
                </MessageContent>
              </Message>
            )}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <div className="mt-4 flex flex-wrap gap-2">
          {CHIPS.map((chip) => (
            <Button
              key={chip}
              size="sm"
              variant="outline"
              className="h-auto max-w-full rounded-full px-3 py-1.5 text-xs whitespace-normal"
              onClick={() => send(chip)}
            >
              {chip}
            </Button>
          ))}
        </div>

        <PromptInput
          className="mt-4"
          onSubmit={(_message, event) => {
            event.preventDefault();
            send(input);
          }}
        >
          <PromptInputTextarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.currentTarget.value)}
            placeholder="Pregunte por cobros, entregas, gastos o seguimientos..."
          />
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit status={status} disabled={!input.trim() || status !== "ready"} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </AppShell>
  );
}

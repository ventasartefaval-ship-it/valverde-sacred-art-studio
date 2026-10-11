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
import {
  accountsPayable,
  cashFlow,
  moldCostPerCopy,
  moldRemainingCopies,
  overduePayables,
  projectBalance,
  projectExpenses,
  projectFinance,
  projectPaidPercent,
  projectSteps,
  sellerReport,
  stepsProgress,
  useStore,
} from "@/lib/store";

import emblema from "@/assets/valverde-ia-emblema.png";
import { CostDraftCard, type DraftState } from "@/components/valverde/CostDraftCard";
import { guayaquilToday, parseCostIntent, type CostDraft } from "@/lib/valverde/cost-intent";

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
  draftId?: string;
}

const CHIPS = [
  "¿Cuánto me cuesta producir una Virgen de 160 cm?",
  "¿Cuántos galones de resina estoy utilizando en promedio?",
  "¿Cuánto me cuesta cada copia utilizando este molde?",
  "¿Cuál fue el costo estimado frente al costo real de mis proyectos?",
  "¿A cuánto debería vender esta escultura para obtener un markup del 200%?",
  "¿A qué precio debo vender si la venta la hace Chiara o Polanco?",
  "¿Cuánto tengo en comisiones pendientes por pagar?",
  "¿Cuál es mi proyecto más rentable?",
  "¿Qué clientes debo contactar hoy?",
  "¿Cuánto dinero tengo pendiente por cobrar?",
  "¿Cómo va el inventario y qué materiales están en stock bajo?",
  "¿Cuánto debo a proveedores y qué compras están vencidas?",
  "¿Cómo está el flujo de caja de este mes?",
  "¿En qué etapa de producción va cada obra?",
];

function ValverdeIA() {
  const {
    clients,
    projects,
    expenses,
    molds,
    techSheets,
    quotes,
    sellers,
    laborEntries,
    commissionPayments,
    inventory,
    purchases,
    suppliers,
    productionSteps,
    recordCost,
  } = useStore();
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const patchDraft = (id: string, patch: Partial<DraftState>) =>
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  const confirmDraft = async (id: string) => {
    const st = drafts[id];
    if (!st || st.status === "saving" || st.status === "saved") return;
    patchDraft(id, { status: "saving", error: undefined });
    const d: CostDraft = st.draft;
    try {
      const savedId =
        d.kind === "mano_obra"
          ? await recordCost({
              table: "labor_entries",
              labor: {
                id: d.id,
                projectId: d.projectId,
                person: d.person,
                role: d.role || "Otros",
                stage: "D. Mano de obra",
                date: d.date,
                quantity: 1,
                unit: "Jornada",
                rate: d.amount,
                amount: d.amount,
                notes: `${d.concept} · registrado con Valverde IA`,
              },
            })
          : await recordCost({
              table: "cost_entries",
              expense: {
                id: d.id,
                projectId: d.kind === "operativo" ? "" : d.projectId,
                date: d.date,
                stage: d.kind === "operativo" ? "F. Otros" : d.stage || "F. Otros",
                category:
                  d.kind === "operativo" ? d.category : d.stage ? d.stage.slice(3) : "Otros",
                concept: d.concept,
                quantity: 1,
                unit: "Unidad",
                unitCost: d.amount,
                amount: d.amount,
                supplier: d.person,
                notes:
                  d.kind === "operativo"
                    ? "Gasto operativo · registrado con Valverde IA"
                    : "Registrado con Valverde IA",
              },
            });
      patchDraft(id, { status: "saved", savedId });
    } catch (err) {
      patchDraft(id, { status: "error", error: err instanceof Error ? err.message : String(err) });
    }
  };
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

      const realCost = (p: (typeof projects)[number]) =>
        projectFinance(p, expenses, molds, laborEntries, sellers).totalCost;

      if (q.includes("proveedor") || q.includes("cuentas por pagar") || q.includes("debo a")) {
        const payable = accountsPayable(purchases);
        const overdue = overduePayables(purchases, today);
        const bySupplier = suppliers
          .map((s) => ({
            supplier: s,
            balance: accountsPayable(purchases.filter((c) => c.supplierId === s.id)),
          }))
          .filter((x) => x.balance > 0)
          .sort((a, b) => b.balance - a.balance);
        return [
          `Debe **${currency(payable)}** a proveedores, repartidos así:`,
          "",
          ...bySupplier.map(
            (x) => `- ${x.supplier.company || x.supplier.name}: ${currency(x.balance)}`,
          ),
          "",
          overdue.length
            ? `Hay **${overdue.length} compras vencidas**: ${overdue
                .map((c) => `${c.code} (${c.concept}, vencía ${longDate(c.dueDate)})`)
                .join(" · ")}.`
            : "Ninguna compra está vencida.",
        ].join("\n");
      }

      if (q.includes("flujo de caja") || q.includes("caja")) {
        const flow = cashFlow(
          { from: `${month}-01`, to: today },
          projects,
          purchases,
          commissionPayments,
          sellers,
        );
        return [
          `**Flujo de caja del mes** (${longDate(flow.from)} — ${longDate(flow.to)}):`,
          "",
          `- Dinero efectivamente cobrado: ${currency(flow.collected)}`,
          `- Dinero efectivamente pagado: ${currency(flow.paidOut)} (compras ${currency(
            flow.paidPurchases,
          )} · comisiones ${currency(flow.paidCommissions)})`,
          `- Flujo del período: **${currency(flow.net)}**`,
          "",
          `Por cobrar ${currency(flow.receivable)} · por pagar ${currency(
            flow.payable,
          )} · comisiones pendientes ${currency(flow.pendingCommissions)}.`,
          "",
          "Recuerde que el flujo de caja no es la utilidad: solo mide el dinero que entró y salió.",
        ].join("\n");
      }

      if (
        q.includes("etapa") ||
        q.includes("avance de producción") ||
        q.includes("orden de trabajo")
      ) {
        const active = projects.filter((p) => p.status !== "Entregado");
        const lines = active.map((p) => {
          const steps = projectSteps(productionSteps, p.id);
          const current =
            steps.find((s) => s.status === "En proceso") ??
            steps.find((s) => s.status === "Pendiente");
          const progress = stepsProgress(productionSteps, p.id);
          return `- ${p.code ?? p.id} · ${p.name}: ${
            progress === null ? "sin etapas registradas" : `${progress}% de avance`
          }${current ? ` · etapa actual «${current.name}» (${current.responsible || "sin responsable"})` : ""}`;
        });
        const stopped = productionSteps.filter((s) => s.status === "Detenida");
        return [
          "**Avance de las órdenes de trabajo**:",
          "",
          ...lines,
          "",
          stopped.length
            ? `Atención: ${stopped.length} etapas están detenidas.`
            : "Ninguna etapa está detenida.",
        ].join("\n");
      }

      if (q.includes("comisi")) {
        const reports = sellers.map((s) => sellerReport(s, projects, commissionPayments, sellers));
        const pending = reports.reduce((s, r) => s + r.pending, 0);
        return [
          `Tiene **${currency(pending)} en comisiones pendientes por pagar**. Recuerde que la comisión se genera solo sobre el dinero efectivamente cobrado, nunca sobre el saldo pendiente.`,
          "",
          ...reports.map(
            (r) =>
              `- ${r.seller.name} (${r.seller.commissionRate}%): cobrado ${currency(
                r.collected,
              )} · generada ${currency(r.generated)} · pagada ${currency(r.paid)} · pendiente **${currency(
                r.pending,
              )}** (${r.status})`,
          ),
          "",
          "Puede registrar los pagos de comisión en la sección Vendedores y Comisiones.",
        ].join("\n");
      }

      if (q.includes("chiara") || q.includes("polanco") || q.includes("venta la hace")) {
        const ref = techSheets[0];
        const base = ref?.averageCost ?? 900;
        const lines = sellers.map((s) => {
          const rate = s.commissionRate / 100;
          const price = (base * 3) / (1 - rate);
          const commission = price * rate;
          return `- Con ${s.name} (${s.commissionRate}%): precio **${currency(
            price,
          )}** · comisión ${currency(commission)} · utilidad del taller ${currency(
            price - base - commission,
          )}`;
        });
        return [
          `Para mantener la Regla Valverde (×3) con costo real de ${currency(
            base,
          )}, el precio se ajusta según quién realiza la venta:`,
          "",
          ...lines,
          "",
          "En el Cotizador el porcentaje de comisión se incorpora antes de recomendar el precio, así el margen del taller no se reduce.",
        ].join("\n");
      }

      if (q.includes("estimado") || (q.includes("presupuest") && q.includes("real"))) {
        const rows = projects
          .map((p) => projectFinance(p, expenses, molds, laborEntries, sellers))
          .filter((r) => r.estimatedCost > 0);
        return [
          "Comparación entre costo estimado y costo real de cada obra:",
          "",
          ...rows.map(
            (r) =>
              `- ${r.project.name}: estimado ${currency(r.estimatedCost)} · real ${currency(
                r.totalCost,
              )} · variación ${r.variance >= 0 ? "+" : ""}${currency(r.variance)} (${r.variancePercent.toFixed(
                1,
              )}%) · utilidad neta ${currency(r.netProfit)}`,
          ),
          "",
          "El detalle completo está en la sección Rentabilidad.",
        ].join("\n");
      }

      if (q.includes("inventario") || q.includes("stock")) {
        const low = inventory.filter((i) => i.availableQty <= i.minStock);
        return [
          `El inventario tiene **${inventory.length} materiales** registrados y ${low.length} en stock bajo:`,
          "",
          ...(low.length
            ? low.map(
                (i) =>
                  `- ${i.material}: ${i.availableQty} ${i.unit} disponibles (mínimo ${i.minStock}) · proveedor ${i.supplier}`,
              )
            : ["- Todos los materiales están sobre el stock mínimo."]),
          "",
          "Las compras y los consumos por obra se registran en la sección Inventario.",
        ].join("\n");
      }

      if (q.includes("copia") || (q.includes("molde") && !q.includes("cuesta producir"))) {
        return [
          "Costo amortizado por copia de cada molde del taller:",
          "",
          ...molds.map(
            (m) =>
              `- ${m.name}: ${currency(m.cost)} ÷ ${m.estimatedCopies} copias = **${currency(
                moldCostPerCopy(m),
              )} por copia** · realizadas ${m.copiesMade}, restantes ${moldRemainingCopies(m)}`,
          ),
          "",
          "Ese valor se suma al costo real de la obra cuando asigna el molde al proyecto, en la sección Moldes o en la ficha del proyecto.",
        ].join("\n");
      }

      if (q.includes("markup") || q.includes("margen") || q.includes("debería vender")) {
        const ref = techSheets[0];
        const base = ref?.averageCost ?? 900;
        return [
          `Con la **Regla Valverde** el precio recomendado es el costo real × 3 (markup 200%, margen 66,7%).`,
          "",
          ref
            ? `Tomando la ficha técnica de *${ref.name} ${ref.size}* con costo real promedio de ${currency(base)}:`
            : `Tomando un costo real de ${currency(base)}:`,
          `- Precio mínimo (×1,5): ${currency(base * 1.5)}`,
          `- Precio recomendado (×3): **${currency(base * 3)}**`,
          `- Ganancia estimada: ${currency(base * 3 - base)}`,
          `- Anticipo sugerido (50%): ${currency((base * 3) / 2)}`,
          "",
          "En el Cotizador puede cambiar el multiplicador (×2 a ×4 o personalizado) o fijar un precio final manual por valor artístico.",
        ].join("\n");
      }

      if (
        q.includes("resina") ||
        q.includes("galon") ||
        q.includes("galón") ||
        q.includes("promedio de material")
      ) {
        const lines = techSheets.flatMap((t) =>
          t.items
            .filter((i) => i.material.toLowerCase().includes("resina"))
            .map((i) => `- ${t.name} ${t.size}: ${i.quantity} ${i.unit} por pieza`),
        );
        const totalResin = expenses
          .filter((e) => e.category === "Resina" || e.concept.toLowerCase().includes("resina"))
          .reduce((s, e) => s + e.quantity, 0);
        return [
          "Consumo promedio de resina según las fichas técnicas de producción:",
          "",
          ...(lines.length ? lines : ["- Aún no hay fichas con consumo de resina registrado."]),
          "",
          `En los registros de costos lleva **${totalResin} unidades de compra de resina** cargadas a las obras en curso.`,
          "",
          "Sugerencia: compre por lote cuando tenga dos o más copias programadas del mismo molde.",
        ].join("\n");
      }

      if (q.includes("cuesta producir") || q.includes("ficha") || q.includes("virgen")) {
        const sheet =
          techSheets.find((t) => q.includes(t.name.toLowerCase())) ?? techSheets[0] ?? null;
        if (!sheet) return "Aún no hay fichas técnicas de producción registradas.";
        return [
          `Ficha técnica de producción — **${sheet.name} ${sheet.size}**:`,
          "",
          ...sheet.items.map((i) => `- ${i.material}: ${i.quantity} ${i.unit}`),
          `- Jornadas de trabajo: ${sheet.workDays}`,
          `- Acabado: ${sheet.finishing}`,
          "",
          `Costo real promedio: **${currency(sheet.averageCost)}** · piezas producidas: ${sheet.producedCount}.`,
          `Con la Regla Valverde (×3) el precio recomendado sería **${currency(sheet.averageCost * 3)}**.`,
        ].join("\n");
      }

      if (q.includes("rentab") || q.includes("ganancia") || q.includes("gast")) {
        const ranked = [...projects]
          .map((p) => ({ p, profit: p.price - realCost(p) }))
          .sort((a, b) => b.profit - a.profit);
        const top = ranked[0];
        return [
          top
            ? `Su proyecto más rentable es **${top.p.name}**, con una ganancia real estimada de **${currency(top.profit)}**.`
            : "Aún no hay proyectos registrados.",
          "",
          "Ranking de rentabilidad (precio − costo real, incluyendo molde amortizado):",
          "",
          ...ranked.map(
            ({ p, profit }) =>
              `- ${p.name}: precio ${currency(p.price)} · costo real ${currency(realCost(p))} · ganancia ${currency(profit)}`,
          ),
          "",
          `Gasto total registrado en el taller: **${currency(expenses.reduce((s, e) => s + e.amount, 0))}**.`,
        ].join("\n");
      }

      if (
        q.includes("cobro") ||
        q.includes("cobrar") ||
        q.includes("saldo") ||
        q.includes("pendiente por")
      ) {
        const pend = projects.filter((p) => projectBalance(p) > 0);
        const total = pend.reduce((s, p) => s + projectBalance(p), 0);
        return [
          `Tiene **${currency(total)} pendientes por cobrar** en ${pend.length} obras:`,
          "",
          ...pend.map((p) => {
            const c = clients.find((x) => x.id === p.clientId);
            return `- ${p.name} — ${currency(projectBalance(p))} (${projectPaidPercent(p)}% pagado) · ${c?.organization ?? "sin cliente"} · entrega ${longDate(p.dueDate)}`;
          }),
          "",
          "Sugerencia: priorice las obras en estado *Listo para entrega*, donde el saldo se cobra contra entrega.",
        ].join("\n");
      }

      if (q.includes("entrega") || q.includes("fecha")) {
        const due = projects.filter((p) => p.dueDate.slice(0, 7) === month);
        if (due.length === 0)
          return "Este mes no hay entregas programadas. La próxima entrega prevista está fuera del mes en curso.";
        return [
          `Este mes tiene **${due.length} entregas previstas**:`,
          "",
          ...due.map((p) => `- ${p.name} — ${longDate(p.dueDate)} · estado: ${p.status}`),
        ].join("\n");
      }

      if (q.includes("cotiza")) {
        const pendientes = quotes.filter((x) => x.status === "Borrador" || x.status === "Enviada");
        return [
          `Hay **${pendientes.length} cotizaciones pendientes** de respuesta:`,
          "",
          ...pendientes.map((x) => `- ${x.code} · ${x.workName} · estado ${x.status}`),
          "",
          "Las cotizaciones aceptadas pueden convertirse en proyecto con un clic desde el Cotizador.",
        ].join("\n");
      }

      if (
        q.includes("seguimiento") ||
        q.includes("contactar") ||
        q.includes("cliente") ||
        q.includes("hoy")
      ) {
        const list = clients.filter((c) => c.nextFollowUp <= today);
        if (list.length === 0)
          return "Hoy no tiene seguimientos pendientes. El próximo contacto sugerido aparece en la ficha de cada cliente.";
        return [
          `Debe contactar a **${list.length} clientes** (seguimiento de hoy o atrasado):`,
          "",
          ...list.map(
            (c) =>
              `- ${c.name} (${c.organization}, ${c.city}) · interés: ${c.interest} · estado: ${c.stage} · programado ${longDate(c.nextFollowUp)}`,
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
        `- ${quotes.filter((x) => x.status !== "Aceptada" && x.status !== "Rechazada").length} cotizaciones pendientes`,
        "",
        "Pregúnteme por costos de producción, consumo de materiales, rentabilidad, moldes, cobros o seguimientos del día.",
      ].join("\n");
    },
    [
      clients,
      projects,
      expenses,
      molds,
      techSheets,
      quotes,
      sellers,
      laborEntries,
      commissionPayments,
      inventory,
      purchases,
      suppliers,
      productionSteps,
    ],
  );

  const send = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text: clean };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      const pendingOpen = Object.values(drafts).some(
        (x) => x.status === "pending" || x.status === "error",
      );
      const intent = parseCostIntent(clean, {
        projects,
        knownPeople: [...suppliers.map((x) => x.name), ...laborEntries.map((l) => l.person)].filter(
          Boolean,
        ),
        today: guayaquilToday(),
      });
      if (intent.kind !== "none" || pendingOpen) {
        let reply = "";
        let draftId: string | undefined;
        if (intent.kind === "draft") {
          draftId = crypto.randomUUID();
          const id = draftId;
          setDrafts((prev) => ({
            ...prev,
            [id]: { draft: { ...intent.draft, id }, notes: intent.notes, status: "pending" },
          }));
          reply =
            "Preparé esta ficha. Revísela y pulse **Confirmar registro** para guardarla; nada se guarda hasta entonces.";
        } else if (intent.kind === "none") {
          reply =
            "Tiene una ficha pendiente. Para guardarla use el botón **Confirmar registro**; escribir «sí» no guarda nada.";
        } else reply = intent.message;
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: "assistant", text: reply, draftId },
        ]);
        focusInput();
        return;
      }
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
    [answer, focusInput, drafts, projects, suppliers, laborEntries],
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
                  {m.draftId && drafts[m.draftId] && (
                    <CostDraftCard
                      state={drafts[m.draftId]}
                      projects={projects}
                      onChange={(d) =>
                        patchDraft(m.draftId as string, {
                          draft: d,
                          status:
                            drafts[m.draftId as string].status === "error" ? "error" : "pending",
                        })
                      }
                      onConfirm={() => confirmDraft(m.draftId as string)}
                      onCancel={() => patchDraft(m.draftId as string, { status: "cancelled" })}
                    />
                  )}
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

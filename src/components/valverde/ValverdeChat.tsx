import { isProjectCommand, PROJECT_VOICE_DRAFT } from "@/lib/valverde/project-command";
import { parseVoiceCommand, type CommandDraft } from "@/lib/valverde/voice-commands";
import { VoiceCommandReview } from "./VoiceCommandReview";
import { CostDraftCard, type DraftState } from "./CostDraftCard";
import { parseCostIntent } from "@/lib/valverde/cost-intent";
import { parseNoteCommand } from "@/lib/valverde/note-command";
import { createNoteOnce } from "@/lib/notes";
import { parseNoteAction, type NoteActionCommand } from "@/lib/valverde/note-command";
import { NoteActionReview } from "@/components/valverde/VoiceCommandReview";
import { forgetPendingNote, pendingNoteText, rememberPendingNote } from "@/lib/valverde/pending-note";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SalesCommandDialog } from "./SalesCommandDialog";
import {
  isSalesQuestion,
  saleCommand,
  targetCommand,
  resolveSalesPeriod,
  commercialReport,
  commercialText,
  targetFor,
  amountValue,
} from "@/lib/valverde/sales-query";
import { loadSalesPlanning } from "@/lib/sales-planning-repo";
import { loadPeriodTargets } from "@/lib/sales-commands-repo";
import { isDeliveryQuestion } from "@/lib/valverde/delivery-query";
import { loadLoans } from "@/lib/loans-repo";
import { isLoanQuestion, loanAnswer } from "@/lib/valverde/loan-query";
import { loadSupplierPayments } from "@/lib/supplier-payments";
import { isProjectManagementQuestion, matchingPhotoProjects, projectManagementAnswer } from "@/lib/projects/assistant";
import { loadProjectManagement } from "@/lib/projects/repo";
import { loadPhotos } from "@/lib/photos/repo";
import { loadArchive, documentUrl, readDocumentAuxiliary } from "@/lib/documents/repo";
import { supabase } from "@/integrations/supabase/client";
import { semanticDocuments } from "@/lib/valverde/semantic-documents";
import {
  documentConversation,
  isDocumentQuestion,
  canConsultDocument,
  quoteDocuments,
} from "@/lib/valverde/document-conversation";
import { useConversationMemory } from "./ConversationMemory";
import { VoiceInput } from "./VoiceInput";
import { toast } from "sonner";
import { expandFinancialFollowup, isFinancialFollowup } from "@/lib/valverde/financial";
import type { StoreData } from "@/lib/supabase-repo";
import { EvidenceResult } from "@/components/valverde/EvidenceResult";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Plus, SlidersHorizontal, Sparkles } from "lucide-react";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { loadAll } from "@/lib/supabase-repo";
import { useStore } from "@/lib/store";
import { answerQuestion, resolveQueryScope, QUESTIONS, type Answer } from "@/lib/valverde/assistant";
import { tallerEvidence } from "@/lib/valverde/taller";
import { useKnowledge } from "@/lib/valverde/use-knowledge";
import { loadKnowledge } from "@/lib/valverde/knowledge-repo";
import emblema from "@/assets/valverde-ia-emblema.png";

export function ValverdeChat() {
  const store = useStore();
  const [command, setCommand] = useState<CommandDraft | null>(null);
  const [noteAction, setNoteAction] = useState<{ command: NoteActionCommand; question: string } | null>(null);
  useEffect(() => {
    setNoteAction(null);
  }, [store.userEmail, store.authed]);
  const [costDraft, setCostDraft] = useState<DraftState | null>(null);
  async function confirmCost() {
    if (!costDraft || costDraft.status === "saving" || costDraft.status === "saved") return;
    const d = costDraft.draft;
    setCostDraft({ ...costDraft, status: "saving" });
    try {
      if (d.kind === "mano_obra")
        await store.saveLaborEntry({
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
          notes: d.concept + " · registrado con Valverde IA",
        });
      else
        await store.saveExpense({
          id: d.id,
          scope: d.kind === "operativo" ? "operating" : "production",
          projectId: d.kind === "operativo" ? "" : d.projectId,
          date: d.date,
          stage: d.stage || "F. Otros",
          category: d.kind === "operativo" ? d.category : d.stage?.slice(3) || "Otros",
          concept: d.concept,
          quantity: 1,
          unit: "Unidad",
          unitCost: d.amount,
          amount: d.amount,
          supplier: d.person,
          notes: "Registrado con Valverde IA",
        });
      const { data, error } = await (supabase as any)
        .from(d.kind === "mano_obra" ? "labor_entries" : "cost_entries")
        .select("id")
        .eq("id", d.id)
        .single();
      if (error || !data) throw new Error(error?.message || "No se pudo comprobar el registro");
      await store.refresh();
      setCostDraft({ ...costDraft, status: "saved", savedId: d.id });
    } catch (e) {
      setCostDraft({
        ...costDraft,
        status: "error",
        error: e instanceof Error ? e.message : "No se pudo guardar",
      });
    }
  }

  const [salesCommand, setSalesCommand] = useState<string | null>(null);
  const brain = useKnowledge();
  const [scope, setScope] = useState<"taller" | "cerebro">("taller");
  const [input, setInput] = useState("");
  const [dictating, setDictating] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const { messages, setMessages, documentContext, setDocumentContext } = useConversationMemory();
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
  const [savingNote, setSavingNote] = useState(false);
  useEffect(() => {
    let active = true;
    if (store.authed)
      void supabase.auth
        .getUser()
        .then(({ data }) => {
          if (!active || !data.user) return;
          try {
            const pending = pendingNoteText(sessionStorage, data.user.id);
            if (pending) setInput((current) => current || pending);
          } catch {
            // Failed recovery must not start a write or erase the user's current text.
          }
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [store.authed, store.userEmail]);
  async function send(question: string) {
    if (!question.trim() || inFlight.current) return;
    if (command || noteAction) return;
    const noteCommand = parseNoteCommand(question);
    if (noteCommand) {
      inFlight.current = true;
      setQuerying(true);
      setSavingNote(true);
      const reply = (text: string, savedId?: string) =>
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            question,
            answer: { kind: savedId ? "records" : "missing", sources: [], text },
            ...(savedId ? { noteId: savedId } : {}),
            scope: "taller",
            at: new Date().toLocaleString("es-EC"),
          },
        ]);
      if (noteCommand.kind === "missing") {
        reply(
          `¿Qué desea guardar en ${noteCommand.noteKind === "Pendiente" ? "el pendiente" : noteCommand.noteKind === "Lluvia de ideas" ? "la lluvia de ideas" : "la nota"}? Escriba o dicte el contenido después de los dos puntos. No se creó ninguna nota.`,
        );
        setInput("");
      } else {
        try {
          const { data, error: authError } = await supabase.auth.getUser();
          if (authError || !data.user) throw new Error("Sesión no disponible");
          const draft = {
            title: noteCommand.title,
            content: noteCommand.content,
            kind: noteCommand.noteKind,
          };
          const pending = rememberPendingNote(sessionStorage, data.user.id, question, draft);
          const saved = await createNoteOnce(pending.id, draft, data.user.id);
          window.dispatchEvent(new Event("valverde-notes-changed"));
          try {
            forgetPendingNote(sessionStorage, data.user.id, pending.id);
          } catch {
            // Keeping a receipt after a storage failure is safer than creating another id.
          }
          reply(
            `${saved.kind} guardada en Notas y pendientes.\n\nTítulo: ${saved.title}\n\n${saved.content}`,
            saved.id,
          );
          setInput("");
        } catch {
          // Keep the text in the box; never claim it was saved, never auto-retry.
          setInput(question);
          reply(
            "No se pudo confirmar que la nota quedó guardada. Tu texto sigue en el cuadro. Revisa la sesión y la conexión, y comprueba Notas y pendientes antes de reenviar. No se hizo ningún reintento automático.",
          );
        }
      }
      inFlight.current = false;
      setQuerying(false);
      setSavingNote(false);
      return;
    }
    const action = parseNoteAction(question);
    if (action) {
      setNoteAction({ command: action, question });
      setInput("");
      return;
    }
    if (loading || error) return;
    if (isProjectCommand(question)) {
      sessionStorage.setItem(PROJECT_VOICE_DRAFT, question);
      window.location.assign("/proyectos?voz=1");
      return;
    }
    const proposal = parseVoiceCommand(question, {
      today,
      supplierNames: store.suppliers.map((s) => s.name),
      projects: store.projects,
      suppliers: store.suppliers,
      purchases: store.purchases,
    });
    const costIntent = parseCostIntent(question, {
      projects: store.projects,
      knownPeople: [...store.suppliers.map((p) => p.name), ...store.laborEntries.map((p) => p.person)],
      today,
    });
    inFlight.current = true;
    setQuerying(true);
    if (
      saleCommand(question) ||
      targetCommand(question) ||
      (isSalesQuestion(question) && !proposal && costIntent.kind === "none")
    ) {
      try {
        if (saleCommand(question) || targetCommand(question)) {
          setSalesCommand(question);
        } else {
          const [records, planning, custom] = await Promise.all([loadAll(), loadSalesPlanning(), loadPeriodTargets()]);
          const period = resolveSalesPeriod(question, today);
          const explicit = question.match(/(?:alcanzar|llegar a)(?: los)?\s+\$?([\d.,]+)/i);
          const goal = explicit ? amountValue(explicit[1]!) : targetFor(period, planning.targets, custom);
          if (goal !== undefined && !Number.isFinite(goal)) throw new Error("Aclara el importe de la meta.");
          const report = commercialReport(records.projects, planning.dates, period, today, goal);
          setMessages((prev) => [
            ...prev,
            {
              id: crypto.randomUUID(),
              question,
              answer: { kind: "records", sources: [], text: commercialText(report, period, goal) },
              scope: "taller",
              at: new Date().toLocaleString("es-EC"),
            },
          ]);
        }
      } catch (e) {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            question,
            answer: {
              kind: "missing",
              sources: [],
              text: `No pude completar la consulta comercial: ${e instanceof Error ? e.message : "fallo de conexión"}`,
            },
            scope: "taller",
            at: new Date().toLocaleString("es-EC"),
          },
        ]);
      } finally {
        setInput("");
        inFlight.current = false;
        setQuerying(false);
      }
      return;
    }
    if (proposal && proposal.kind !== "expense") {
      setCommand(proposal);
      setInput("");
      inFlight.current = false;
      setQuerying(false);
      return;
    }
    if (costIntent.kind !== "none") {
      if (costIntent.kind === "draft")
        setCostDraft({
          draft: { ...costIntent.draft, id: crypto.randomUUID() },
          notes: costIntent.notes,
          status: "pending",
        });
      else
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            question,
            answer: { kind: "missing", sources: [], text: costIntent.message },
            scope: "taller",
            at: new Date().toLocaleString("es-EC"),
          },
        ]);
      setInput("");
      inFlight.current = false;
      setQuerying(false);
      return;
    }
    if (isLoanQuestion(question)) {
      let answer: Answer;
      try {
        answer = loanAnswer(question, await loadLoans(), today);
      } catch (e) {
        answer = {
          kind: "missing",
          sources: [],
          text: `No pude consultar los préstamos: ${e instanceof Error ? e.message : "fallo de conexión"}. No es posible confirmar saldos.`,
        };
      }
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          question: question.trim(),
          answer,
          scope: "taller",
          at: new Date().toLocaleString("es-EC"),
        },
      ]);
      setInput("");
      setDocumentContext({ ids: [] });
      inFlight.current = false;
      setQuerying(false);
      return;
    }
    const previousFinancialQuery = messages.at(-1)?.answer.financialQuery;
    let effectiveQuestion = previousFinancialQuery
      ? question
      : expandFinancialFollowup(question, messages.at(-1)?.question);
    const clientFollowup = documentContext.clientId && /(?:me debe|saldo|por cobrar|ha pagado)/i.test(question);
    if (clientFollowup) {
      const client = store.clients.find((c) => c.id === documentContext.clientId);
      if (client) effectiveQuestion = `${question} cliente ${client.name}`;
    }
    const projectQuery = isProjectManagementQuestion(effectiveQuestion);
    const documentQuery =
      !projectQuery &&
      !clientFollowup &&
      !isDeliveryQuestion(question) &&
      isDocumentQuestion(question, documentContext) &&
      !/resumen de cotizaciones/i.test(question);
    const queryScope =
      isDeliveryQuestion(question) || documentQuery || projectQuery
        ? "taller"
        : previousFinancialQuery && isFinancialFollowup(question)
          ? "taller"
          : resolveQueryScope(effectiveQuestion, scope);
    let financialData: StoreData | undefined;
    let records: ReturnType<typeof tallerEvidence> = [];
    let knowledge = brain.entries;
    let queryError = error;
    if (queryScope === "taller") {
      try {
        financialData = await loadAll();
        try {
          financialData.supplierPayments = await loadSupplierPayments();
        } catch (e) {
          financialData.supplierPaymentsError =
            e instanceof Error ? e.message : "No se pudo consultar el historial de pagos.";
        }
        records = tallerEvidence(financialData, today);
        queryError = null;
      } catch (cause) {
        queryError = `No se pudieron consultar los registros actuales: ${cause instanceof Error ? cause.message : "fallo de conexión con la base de datos"}`;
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
    if (projectQuery && queryScope === "taller") {
      let answer: Answer;
      try {
        if (!financialData) throw new Error("No se pudieron consultar los datos actuales.");
        const management = await loadProjectManagement();
        const matches = matchingPhotoProjects(effectiveQuestion, financialData);
        const photos =
          /foto|fotograf|imagen/i.test(effectiveQuestion) && matches.length === 1
            ? await loadPhotos("project", matches[0]!.id)
            : undefined;
        answer = projectManagementAnswer(effectiveQuestion, financialData, management.sketches, today, photos);
      } catch (e) {
        answer = {
          kind: "missing",
          text: `No pude verificar los registros: ${e instanceof Error ? e.message : String(e)}`,
          sources: [],
        };
      }
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          question: effectiveQuestion.trim(),
          answer,
          scope: "taller",
          at: new Date().toLocaleString("es-EC"),
        },
      ]);
      setDocumentContext({ ids: [] });
      setInput("");
      inFlight.current = false;
      setQuerying(false);
      return;
    }
    if (queryScope === "taller" && documentQuery) {
      try {
        if (!financialData) throw new Error("No se pudieron consultar los datos actuales.");
        const archive = await loadArchive();
        archive.documents.push(...quoteDocuments(financialData));
        let reply = documentConversation(question, archive.documents, financialData, documentContext);
        if (!reply.documents.length) {
          try {
            const {
              data: { session },
            } = await supabase.auth.getSession();
            if (session) {
              const semantic = await semanticDocuments({
                data: { question },
                headers: { Authorization: `Bearer ${session.access_token}` },
              });
              if (semantic.available)
                reply = documentConversation(question, archive.documents, financialData, documentContext, semantic.ids);
            }
          } catch {
            /* Local results remain usable; no inferred answer on provider failure. */
          }
        }
        const auxiliary: Record<string, string> = {};
        const toRead =
          reply.documents.length === 1
            ? reply.documents
            : reply.documents.length === 0
              ? archive.documents.filter(canConsultDocument).slice(0, 5)
              : [];
        let readFailed = false;
        for (const d of toRead) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 15000);
          try {
            auxiliary[d.id] = await readDocumentAuxiliary(d, controller.signal);
          } catch {
            readFailed = true;
          } finally {
            clearTimeout(timer);
          }
        }
        if (Object.keys(auxiliary).length)
          reply = documentConversation(
            question,
            archive.documents,
            financialData,
            documentContext,
            reply.documents.map((d) => d.id),
            auxiliary,
          );
        if (!reply.documents.length && archive.documents.filter(canConsultDocument).length > 5)
          reply.text +=
            " La lectura de contenido se limitó a cinco archivos; añade un cliente, título o fecha para acotar.";
        if (readFailed)
          reply.text += " No pude leer algún original; la respuesta usa únicamente los metadatos disponibles.";
        if (/\b(guarda|guardar|crea|crear|hazme|nueva cotizacion)\b/i.test(question)) {
          reply.text =
            "Puedo ayudarte a localizar la referencia. Para guardar un archivo o preparar una nueva cotización, abre Documentos o Cotizador y revisa los datos antes de confirmar. No he creado ni cambiado registros.";
        }
        setDocumentContext(reply.context);
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            question: question.trim(),
            answer: {
              text: reply.text,
              sources: [],
              kind: reply.documents.length ? "records" : "missing",
            },
            documents: reply.documents,
            scope: "taller",
            at: new Date().toLocaleString("es-EC"),
          },
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            question: question.trim(),
            answer: {
              text: "No pude consultar el archivo documental ahora. Intenta nuevamente; no puedo confirmar datos sin leer los registros.",
              sources: [],
              kind: "missing",
            },
            scope: "taller",
            at: new Date().toLocaleString("es-EC"),
          },
        ]);
      } finally {
        setInput("");
        inFlight.current = false;
        setQuerying(false);
      }
      return;
    }
    setDocumentContext({ ids: [] });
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
    <div className="mx-auto flex h-[calc(100dvh-12rem)] min-h-[420px] max-w-5xl flex-col overflow-hidden rounded-2xl border border-border/60 bg-background sm:h-[calc(100dvh-10rem)]">
      {command && <VoiceCommandReview initial={command} onClose={() => setCommand(null)} />}
      {noteAction && (
        <NoteActionReview
          key={store.userEmail}
          command={noteAction.command}
          onClose={() => setNoteAction(null)}
          onSaved={(text, id) => {
            setMessages((prev) => [
              ...prev,
              {
                id: crypto.randomUUID(),
                question: noteAction.question,
                answer: { kind: "records", sources: [], text },
                noteId: id,
                scope: "taller",
                at: new Date().toLocaleString("es-EC"),
              },
            ]);
          }}
        />
      )}
      {costDraft && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v && costDraft.status !== "saving") setCostDraft(null);
          }}
        >
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogTitle>Revisar costo</DialogTitle>
            <CostDraftCard
              state={costDraft}
              projects={store.projects}
              onChange={(draft) => setCostDraft({ ...costDraft, draft })}
              onConfirm={confirmCost}
              onCancel={() => setCostDraft(null)}
            />
          </DialogContent>
        </Dialog>
      )}
      {salesCommand && (
        <SalesCommandDialog
          question={salesCommand}
          today={today}
          onClose={() => setSalesCommand(null)}
          onSaved={() => {
            setSalesCommand(null);
            toast.success("Datos comerciales guardados correctamente");
          }}
        />
      )}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border/50 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <Sparkles size={18} aria-hidden="true" />
          <span>Valverde IA</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            onClick={() => setOptionsOpen(true)}
            aria-label="Opciones de Valverde IA"
          >
            <SlidersHorizontal size={16} />
            <span className="hidden sm:inline">Opciones</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            disabled={!messages.length || querying}
            aria-label="Nueva conversación de Valverde IA"
            onClick={() => {
              setMessages([]);
              setDocumentContext({ ids: [] });
            }}
          >
            <Plus size={18} />
            <span className="hidden sm:inline">Nuevo chat</span>
          </Button>
        </div>
      </header>
      <Dialog open={optionsOpen} onOpenChange={setOptionsOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-2xl">
          <DialogTitle>Opciones de Valverde IA</DialogTitle>
          <details className="rounded-sm border p-3">
            <summary className="cursor-pointer text-sm">Comandos de voz</summary>
            <p className="mt-2 text-sm">
              El dictado completa el texto. Revise y pulse Enviar. Las respuestas aparecen por escrito.
            </p>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">
              <li>
                Notas: «Registra en notas y pendientes: comprar pan de oro». Para una tarea: «Registra un pendiente:
                revisar el molde». Dicta, revisa el texto y pulsa Enviar para guardarlo. Estas órdenes no consumen saldo
                de IA ni registran pagos.
              </li>
              <li>Consulta: Resumen de proyectos; Cuentas por pagar; Comisiones pendientes; Busca la cotizacion.</li>
              <li>
                Costos: Registra un costo de 80 dolares por resina para San Sebastian; Registra mano de obra de 80
                dolares a Tulio por lijado; Registra un gasto operativo de 25 dolares en transporte.
              </li>
              <li>
                Salida: Registra un pago de 85 dolares al proveedor Tulio hoy en efectivo. Seleccione la cuenta
                pendiente exacta.
              </li>
              <li>
                Entrada: Registra un cobro de 85 dolares del cliente hoy en efectivo. Seleccione el proyecto. Si solo
                dice abono, confirme el sentido del dinero.
              </li>
              <li>Altas: Crea un cliente; Crea un proyecto. Complete la ficha.</li>
              <li>
                Ventas y metas: Registra una venta; Mi meta de ventas es $5000 para octubre de 2026; Establece la meta
                de noviembre de 2026 en $6000. Requieren la cuenta administradora.
              </li>
            </ul>
            <p className="mt-2 text-sm">
              Revise los datos antes de confirmar. La ficha de pagos, cobros y clientes comprueba si el servicio permite
              guardar. Un borrador no es un registro guardado.
            </p>
          </details>
          <details className="rounded-sm border p-3">
            <summary className="cursor-pointer text-sm">Fuentes y opciones de consulta</summary>
            <p className="text-sm">
              Consulte vendedores, comisiones, pagos, proyectos y cuentas pendientes en Datos del taller. Cada consulta
              lee los registros actuales de su cuenta, sin modificarlos. Cerebro Valverde consulta únicamente
              conocimientos validados. Las preguntas sobre saldos y operaciones se dirigen automáticamente a Datos del
              taller. La conversación se conserva mientras navegas en esta sesión.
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
          </details>
          <details>
            <summary className="cursor-pointer text-sm">Ideas de preguntas</summary>
            <div className="mt-2 flex flex-wrap gap-2">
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
                  onClick={() => {
                    setInput(q);
                    setOptionsOpen(false);
                  }}
                >
                  {q}
                </Button>
              ))}
            </div>
          </details>
        </DialogContent>
      </Dialog>
      {loading && (
        <p className="px-5 pt-3 text-xs text-muted-foreground" role="status">
          Cargando datos…
        </p>
      )}
      {error && (
        <p className="px-5 pt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl gap-8 px-4 py-6 sm:px-6">
          {!messages.length && (
            <div className="flex flex-col items-center justify-center py-6 text-center sm:py-10">
              <img src={emblema} alt="" className="size-12 object-contain" />
              <h2 className="mt-5 font-sans text-2xl font-medium tracking-tight sm:text-3xl">¿En qué te ayudo hoy?</h2>
              <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
                Consulta tu taller, revisa una cotización o prepara un registro.
              </p>
              <div className="mt-6 grid w-full max-w-lg grid-cols-2 gap-2">
                {["Costo de un proyecto", "Ventas de este mes", "Metas de este mes", "Buscar una cotización"].map(
                  (q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setInput(q)}
                      className="rounded-2xl border border-border/70 px-3 py-3 text-left text-xs transition hover:bg-muted sm:text-sm"
                    >
                      {q}
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <article key={m.id} className="min-w-0 space-y-3">
              <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-3xl bg-muted px-5 py-3 text-sm leading-6">
                {m.question}
              </p>
              <p className="text-xs text-muted-foreground">
                {m.scope === "taller" ? "Datos del taller" : "Cerebro Valverde"} · Consultado: {m.at}
              </p>
              <p className="whitespace-pre-line text-sm leading-7" role="status">
                {m.answer.text}
              </p>
              {m.noteId && (
                <a
                  className="inline-flex rounded-md border px-3 py-2 text-sm underline underline-offset-4"
                  href="/notas"
                >
                  Abrir Notas y pendientes
                </a>
              )}
              {m.documents?.map((d) => (
                <section key={d.id} className="rounded-md border p-3 space-y-2">
                  <p className="font-medium">{d.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.document_date || "Sin fecha"} · {d.document_type}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={querying}
                      onClick={() => {
                        setDocumentContext({
                          ids: m.documents!.map((x) => x.id),
                          selectedId: d.id,
                          clientId: d.client_id,
                        });
                        setInput(`¿Cuál era la forma de pago?`);
                      }}
                    >
                      Consultar este documento
                    </Button>
                    {d.id.startsWith("quote:") && (
                      <a href="/cotizador" className="text-sm underline">
                        Ver cotización en Cotizador
                      </a>
                    )}
                    {d.path && (
                      <Button
                        size="sm"
                        onClick={async () => {
                          try {
                            const fresh = (await loadArchive()).documents.find((x) => x.id === d.id);
                            if (!fresh) throw new Error("Documento no disponible");
                            const url = await documentUrl(fresh);
                            const a = document.createElement("a");
                            a.href = url;
                            a.target = "_blank";
                            a.rel = "noopener noreferrer";
                            a.click();
                          } catch {
                            toast.error("No se pudo abrir el original. Actualiza la consulta.");
                          }
                        }}
                      >
                        Ver documento original
                      </Button>
                    )}
                  </div>
                </section>
              ))}
              {!!m.answer.sources.length && (
                <details className="rounded-2xl border border-border/60 p-3">
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                    Ver registros y fuentes ({m.answer.sources.length})
                  </summary>
                  <div className="mt-3 space-y-3">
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
                  </div>
                </details>
              )}
            </article>
          ))}
          {querying && (
            <p role="status" className="animate-pulse text-sm text-muted-foreground">
              {savingNote ? "Guardando tu nota…" : "Consultando tus registros…"}
            </p>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="shrink-0 bg-background px-3 pb-3 pt-2 sm:px-6 sm:pb-4">
        <form
          className="mx-auto max-w-3xl rounded-3xl border border-border bg-muted/30 p-3 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!dictating) send(input);
          }}
        >
          <label htmlFor="valverde-question" className="sr-only">
            Mensaje a Valverde IA
          </label>
          <Textarea
            id="valverde-question"
            value={input}
            disabled={querying}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!dictating) send(input);
              }
            }}
            placeholder="Pregunta a Valverde IA…"
            rows={2}
            className="min-h-14 max-h-40 resize-none border-0 bg-transparent px-2 py-1 text-base shadow-none focus-visible:ring-0 sm:text-sm"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="[&_button]:h-10 [&_button]:rounded-full [&_button]:bg-transparent [&_button]:px-3 [&_button]:text-foreground [&_button]:shadow-none [&_button:hover]:bg-muted">
              <VoiceInput
                disabled={querying}
                onListeningChange={setDictating}
                onText={(text) => setInput((old) => `${old}${old.trim() ? " " : ""}${text}`)}
              />
            </div>
            <Button
              type="submit"
              aria-label="Enviar mensaje a Valverde IA"
              disabled={
                !input.trim() ||
                dictating ||
                querying ||
                (!parseNoteCommand(input) && !parseNoteAction(input) && (loading || !!error))
              }
              className="size-10 rounded-full bg-foreground p-0 text-background hover:bg-foreground/80"
            >
              <ArrowUp size={20} />
            </Button>
          </div>
        </form>
        <p className="mt-2 text-center text-[10px] text-muted-foreground">
          Para guardar una nota, dicta «Registra una nota: …»; para una idea, «Registra en lluvia de ideas: …». Revisa y
          pulsa Enviar. Los pagos y demás registros requieren su confirmación. Puedes decir «Elimina la nota: título» o
          «Completa la tarea: título» y confirmar la acción.
        </p>
      </div>
    </div>
  );
}

import { VoiceInput } from "./VoiceInput";
import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { useCommissionAdmin } from "@/lib/commission-access";
import { WORK_TYPES, CLIENT_TYPES, PAYMENT_METHODS } from "@/lib/types";
import {
  draftSale,
  amountValue,
  clientMatches,
  resolveSalesPeriod,
  monthPeriod,
  targetCommand,
  targetAmount,
  targetPeriod,
} from "@/lib/valverde/sales-query";
import { saveSalesTarget } from "@/lib/sales-planning-repo";
import {
  registerConfirmedSale,
  savePeriodTarget,
  SALES_COMMAND_WRITES_ENABLED,
  SALES_COMMAND_BLOCK,
} from "@/lib/sales-commands-repo";
import { commissionCurrency as money } from "@/lib/commissions";
export function SalesCommandDialog({
  question,
  today,
  onClose,
  onSaved,
}: {
  question: string;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const store = useStore();
  const admin = useCommissionAdmin();
  const isTarget = targetCommand(question);
  const [draft, setDraft] = useState(() => draftSale(question, today));
  const [clientId, setClientId] = useState(() => {
    const matches = clientMatches(store.clients, draft.client);
    return matches.length === 1 ? matches[0]!.id : "";
  });
  const [dictation, setDictation] = useState(question);
  function fillFromSpeech(text: string) {
    setDictation(text);
    const next = draftSale(text, today);
    setDraft((prev) => ({
      ...prev,
      ...Object.fromEntries(
        Object.entries(next).filter(([key, value]) => key !== "date" && value !== ""),
      ),
    }));
    if (next.client) {
      const found = clientMatches(store.clients, next.client);
      setClientId(found.length === 1 ? found[0]!.id : "");
      setProjectId("");
    }
    if (/óleo|oleo/i.test(text)) setWorkType("Óleo sobre lienzo o tabla");
    if (/señor|señora/i.test(text)) setClientType("Coleccionista privado");
    const payment = PAYMENT_METHODS.find((m) =>
      text.toLocaleLowerCase().includes(m.toLocaleLowerCase()),
    );
    if (payment) setMethod(payment);
  }
  const [projectId, setProjectId] = useState("");
  const [clientType, setClientType] = useState(
    /señor|señora/i.test(question) ? "Coleccionista privado" : "",
  );
  const [workType, setWorkType] = useState(
    /óleo|oleo/i.test(question) ? "Óleo sobre lienzo o tabla" : "",
  );
  const [method, setMethod] = useState(
    PAYMENT_METHODS.find((m) => question.toLocaleLowerCase().includes(m.toLocaleLowerCase())) || "",
  );
  const [period, setPeriod] = useState(() => {
    try {
      return isTarget ? targetPeriod(question, today) : resolveSalesPeriod(question, today);
    } catch {
      return { from: "", to: "" };
    }
  });
  const [goal, setGoal] = useState(() => targetAmount(question));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [review, setReview] = useState(false);
  const request = useRef(crypto.randomUUID());
  const amount = amountValue(draft.amount),
    advance = amountValue(draft.advance);
  const matches = clientMatches(store.clients, draft.client);
  const monthly =
    period.from &&
    period.to &&
    period.from === monthPeriod(period.from.slice(0, 7)).from &&
    period.to === monthPeriod(period.from.slice(0, 7)).to;
  const blocked = !SALES_COMMAND_WRITES_ENABLED && (!isTarget || !monthly);
  const valid = isTarget
    ? Number.isFinite(amountValue(goal)) &&
      amountValue(goal) > 0 &&
      !!period.from &&
      period.to >= period.from
    : !!draft.project.trim() &&
      !!draft.client.trim() &&
      Number.isFinite(amount) &&
      amount > 0 &&
      Number.isFinite(advance) &&
      advance >= 0 &&
      advance <= amount &&
      !!draft.date &&
      draft.date <= today &&
      !!workType &&
      (!!clientId || (!!clientType && matches.length === 0)) &&
      (advance === 0 || !!method);
  async function save() {
    if (lock.current || !valid || !admin || blocked) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (isTarget) {
        if (monthly) await saveSalesTarget(period.from.slice(0, 7), amountValue(goal));
        else await savePeriodTarget(period.from, period.to, amountValue(goal));
      } else
        await registerConfirmedSale(request.current, {
          client_id: clientId,
          client_name: draft.client,
          client_type: clientType,
          project_id: projectId,
          name: draft.project,
          work_type: workType,
          amount,
          advance,
          date: draft.date,
          method,
        });
      await store.refresh();
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const field = (label: string, key: keyof typeof draft, type = "text") => (
    <label className="block">
      {label}
      <Input
        type={type}
        value={draft[key]}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isTarget ? "Revisar meta de ventas" : "Revisar venta cerrada"}</DialogTitle>
        </DialogHeader>
        {error && <p role="alert">{error}</p>}
        {!isTarget && !review && (
          <div className="space-y-2 rounded border p-3">
            <p>
              Cuéntame la venta completa o solo el dato que falta. Por ejemplo: «Concepto óleo del
              Sagrado Corazón, valor 1500, cliente José Pérez, anticipo 750».
            </p>
            <VoiceInput disabled={busy} onText={fillFromSpeech} />
            <label className="block">
              Datos dictados
              <Input value={dictation} onChange={(e) => fillFromSpeech(e.target.value)} />
            </label>
            <Button variant="outline" onClick={() => fillFromSpeech(dictation)}>
              Usar estos datos
            </Button>
            <p>
              Datos pendientes:{" "}
              {[
                !draft.project && "obra o concepto",
                !draft.amount && "valor de venta",
                !draft.client && "cliente",
                draft.advance === "" && "anticipo (o «sin anticipo»)",
                Number(draft.advance) > 0 && !method && "medio de pago",
                !workType && "tipo de obra",
                !clientId && !clientType && "tipo de cliente",
              ]
                .filter(Boolean)
                .join(", ") || "ninguno; revisa antes de confirmar"}
              .
            </p>
          </div>
        )}
        {!review ? (
          <div className="space-y-3">
            {isTarget ? (
              <>
                <label>
                  Mes y año de la meta
                  <Input
                    type="month"
                    value={monthly ? period.from.slice(0, 7) : ""}
                    onChange={(e) => {
                      if (/^\d{4}-\d{2}$/.test(e.target.value))
                        setPeriod(monthPeriod(e.target.value));
                      else setPeriod({ from: "", to: "" });
                    }}
                  />
                </label>
                <p className="text-sm">
                  Seleccione octubre, noviembre u otro mes y revise el importe. Para un periodo
                  personalizado use Desde y Hasta.
                </p>
                <label>
                  Desde
                  <Input
                    type="date"
                    value={period.from}
                    onChange={(e) => setPeriod({ ...period, from: e.target.value })}
                  />
                </label>
                <label>
                  Hasta
                  <Input
                    type="date"
                    value={period.to}
                    onChange={(e) => setPeriod({ ...period, to: e.target.value })}
                  />
                </label>
                <label>
                  Meta de ventas (USD)
                  <Input value={goal} onChange={(e) => setGoal(e.target.value)} />
                </label>
                <p>Si existe una meta para este mismo período, se reemplazará por este importe.</p>
              </>
            ) : (
              <>
                {field("Cliente", "client")}
                <label className="block">
                  Vincular cliente
                  <select
                    className="w-full rounded border p-2"
                    value={clientId}
                    onChange={(e) => {
                      setClientId(e.target.value);
                      setProjectId("");
                    }}
                  >
                    <option value="">Crear cliente nuevo (revisar coincidencias)</option>
                    {store.clients.map((c) => (
                      <option value={c.id} key={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                {matches.length > 0 && (
                  <p>
                    Coincidencias: {matches.map((c) => c.name).join(", ")}. Selecciona el cliente
                    existente para evitar duplicados.
                  </p>
                )}
                {!clientId && (
                  <label>
                    Tipo de cliente
                    <select value={clientType} onChange={(e) => setClientType(e.target.value)}>
                      <option value="">Seleccionar</option>
                      {CLIENT_TYPES.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="block">
                  Proyecto relacionado
                  <select
                    className="w-full rounded border p-2"
                    value={projectId}
                    onChange={(e) => {
                      const p = store.projects.find((p) => p.id === e.target.value);
                      setProjectId(e.target.value);
                      if (p) {
                        setDraft({ ...draft, project: p.name, amount: String(p.price) });
                        setWorkType(p.workType);
                      }
                    }}
                  >
                    <option value="">Nueva obra</option>
                    {store.projects
                      .filter((p) => p.clientId === clientId)
                      .map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                {field("Obra", "project")}
                {field("Venta total (USD)", "amount")}
                {field("Anticipo recibido (USD; escribe 0 si no hubo)", "advance")}
                {field("Fecha real de venta y anticipo", "date", "date")}
                <p>
                  Si el anticipo ocurrió otro día, regístralo por separado en los cobros del
                  proyecto.
                </p>
                <label className="block">
                  Tipo de obra
                  <select value={workType} onChange={(e) => setWorkType(e.target.value)}>
                    <option value="">Seleccionar</option>
                    {WORK_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                {advance > 0 && (
                  <label>
                    Medio de pago
                    <select value={method} onChange={(e) => setMethod(e.target.value)}>
                      <option value="">Seleccionar</option>
                      {PAYMENT_METHODS.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                )}
                <p>
                  La venta se confirmará comercialmente; no se cambiará el estado de producción ni
                  se asumirá una fecha de entrega.
                </p>
              </>
            )}
            <Button disabled={!valid} onClick={() => setReview(true)}>
              Revisar confirmación
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {isTarget ? (
              <p>
                Meta: {money(amountValue(goal))} · {period.from} a {period.to}
              </p>
            ) : (
              <>
                <p>
                  Cliente: {store.clients.find((c) => c.id === clientId)?.name || draft.client} ·
                  Obra: {draft.project}
                </p>
                <p>
                  Venta cerrada: {money(amount)} · Cobrado: {money(advance)} · Pendiente:{" "}
                  {money(amount - advance)}
                </p>
                <p>
                  Fecha: {draft.date} · {workType} · {method || "Sin anticipo"}
                </p>
              </>
            )}
            <Button variant="outline" disabled={busy} onClick={() => setReview(false)}>
              Corregir
            </Button>
            <Button disabled={busy || !admin || blocked || !valid} onClick={() => void save()}>
              Confirmar y guardar
            </Button>
          </div>
        )}
        {blocked && <p role="status">{SALES_COMMAND_BLOCK}</p>}
        {!admin && <p>Se requiere la cuenta administradora para guardar.</p>}
        <Button variant="outline" disabled={busy} onClick={onClose}>
          Cancelar
        </Button>
      </DialogContent>
    </Dialog>
  );
}

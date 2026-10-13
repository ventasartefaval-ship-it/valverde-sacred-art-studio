import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { PAYMENT_METHODS } from "@/lib/types";
import { supabase } from "@/integrations/supabase/client";
import {
  VOICE_COMMAND_WRITES_ENABLED,
  commandPayload,
  type CommandDraft,
} from "@/lib/valverde/voice-commands";

export function VoiceCommandReview({
  initial,
  onClose,
}: {
  initial: CommandDraft;
  onClose: () => void;
}) {
  const store = useStore();
  const [draft, setDraft] = useState(initial),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const [backend, setBackend] = useState<"checking" | "ready" | "unavailable">("checking");
  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error } = await (supabase as any).rpc("voice_command_status");
      if (active) setBackend(!error && data === true ? "ready" : "unavailable");
    })().catch(() => {
      if (active) setBackend("unavailable");
    });
    return () => {
      active = false;
    };
  }, []);
  const locked = useRef(false),
    request = useRef<string | null>(null);
  if (!request.current) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6]! & 15) | 64;
    bytes[8] = (bytes[8]! & 63) | 128;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    request.current = [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join("-");
  }
  const patch = (p: Partial<CommandDraft>) => {
    setDraft({ ...draft, ...p });
    setReview(false);
  };
  const label = {
    expense: "Registrar gasto (no registra un pago)",
    supplier_payment: "Registrar pago a proveedor (salida de dinero)",
    income: "Registrar cobro de cliente (entrada de dinero)",
    client: "Crear cliente",
    payment_direction: "Definir pago o cobro",
  }[draft.kind];
  async function confirm() {
    if (!VOICE_COMMAND_WRITES_ENABLED || backend !== "ready" || !review || locked.current || saved)
      return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const payload = commandPayload(draft);
      const { data: resultId, error: e } = await (supabase as any).rpc("confirm_voice_command", {
        p_request: request.current,
        p_payload: payload,
        p_confirmed: true,
      });
      if (e)
        throw new Error(
          e.message.includes("confirm_voice_command")
            ? "Esta función aún no está activada por el administrador. No se guardó la operación."
            : e.message,
        );
      const { data: receipt, error: receiptError } = await (supabase as any)
        .from("voice_command_receipts")
        .select("result_id")
        .eq("request_id", request.current)
        .single();
      if (receiptError || receipt?.result_id !== resultId)
        throw new Error(
          "No pude verificar el registro. Reintente esta misma ficha para evitar duplicados.",
        );
      setSaved(true);
      await store.refresh();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo confirmar el guardado. Reintente la misma operación; se conserva su identificador para evitar duplicados.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const project = store.projects.find((p) => p.id === draft.project);
  return (
    <section className="space-y-3 rounded border p-4" aria-label="Confirmar comando de Valverde">
      <h3 className="font-display text-lg">{label}</h3>
      {!VOICE_COMMAND_WRITES_ENABLED && (
        <p role="alert">
          Puede preparar y revisar la instrucción. El guardado por voz está deshabilitado hasta
          completar la validación; use los módulos existentes para registrar operaciones.
        </p>
      )}
      {backend !== "ready" && (
        <p role="status">
          {backend === "checking"
            ? "Comprobando si el guardado está disponible…"
            : "Puede preparar y revisar la operación. El guardado no está disponible: falta activar el servicio o recuperar la conexión. No se ha guardado nada."}
        </p>
      )}
      <p className="text-sm">Instrucción: {initial.concept}</p>
      {saved ? (
        <>
          <p role="status">Registro guardado. Consulte el módulo correspondiente.</p>
          <Button onClick={onClose}>Cerrar</Button>
        </>
      ) : (
        <>
          <fieldset disabled={busy || review} className="grid gap-3 sm:grid-cols-2">
            {(draft.kind === "payment_direction" ||
              draft.kind === "supplier_payment" ||
              draft.kind === "income") && (
              <label>
                Sentido del dinero
                <select
                  className="w-full rounded border bg-background p-2"
                  value={draft.kind}
                  onChange={(e) =>
                    patch({
                      kind: e.target.value as CommandDraft["kind"],
                      purchase: "",
                      expectedPaid: 0,
                    })
                  }
                >
                  <option value="payment_direction">Seleccione pago o cobro</option>
                  <option value="supplier_payment">Salida: pago a proveedor</option>
                  <option value="income">Entrada: cobro de cliente</option>
                </select>
              </label>
            )}
            {draft.kind === "client" ? (
              <>
                <label>
                  Nombre
                  <Input value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
                </label>
                <label>
                  Iglesia o institución
                  <Input
                    value={draft.organization}
                    onChange={(e) => patch({ organization: e.target.value })}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Proyecto
                  <select
                    className="w-full rounded border bg-background p-2"
                    value={draft.project}
                    onChange={(e) =>
                      patch({ project: e.target.value, purchase: "", expectedPaid: 0 })
                    }
                  >
                    <option value="">Seleccione la obra exacta</option>
                    {store.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.code}
                      </option>
                    ))}
                  </select>
                </label>
                {project && (
                  <p className="text-sm">
                    Cliente:{" "}
                    {store.clients.find((c) => c.id === project.clientId)?.name ||
                      "Sin cliente asignado"}
                  </p>
                )}
                {draft.kind === "supplier_payment" ? (
                  <label>
                    Cuenta del proveedor
                    <select
                      className="w-full rounded border bg-background p-2"
                      value={draft.purchase}
                      onChange={(e) => {
                        const p = store.purchases.find((p) => p.id === e.target.value);
                        patch({ purchase: e.target.value, expectedPaid: p?.paid ?? 0 });
                      }}
                    >
                      <option value="">Seleccione cuenta pendiente</option>
                      {store.purchases
                        .filter(
                          (p) =>
                            p.projectId === draft.project &&
                            p.total > p.paid &&
                            !(p as any).cancelledAt,
                        )
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {store.suppliers.find((s) => s.id === p.supplierId)?.name} · {p.concept}{" "}
                            · saldo ${(p.total - p.paid).toFixed(2)}
                          </option>
                        ))}
                    </select>
                    <span className="text-xs">
                      Si no existe, registre primero el costo en Gastos; así no se duplica la deuda.
                    </span>
                  </label>
                ) : draft.kind === "expense" ? (
                  <label>
                    Proveedor o responsable
                    <Input value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
                  </label>
                ) : null}
                <label>
                  Importe USD
                  <Input
                    inputMode="decimal"
                    value={draft.amount}
                    onChange={(e) => patch({ amount: e.target.value.replace(",", ".") })}
                  />
                </label>
                <label>
                  Fecha
                  <Input
                    type="date"
                    value={draft.date}
                    onChange={(e) => patch({ date: e.target.value })}
                  />
                </label>
                <label>
                  Forma de pago
                  <select
                    className="w-full rounded border bg-background p-2"
                    value={draft.method}
                    onChange={(e) => patch({ method: e.target.value })}
                  >
                    <option value="">Seleccione</option>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Concepto
                  <Input
                    value={draft.concept}
                    onChange={(e) => patch({ concept: e.target.value })}
                  />
                </label>
              </>
            )}
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {review && (
            <p className="font-medium">
              Revise los datos anteriores. Solo «Confirmar y guardar» registrará la operación.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            {review ? (
              <>
                <Button variant="outline" disabled={busy} onClick={() => setReview(false)}>
                  Corregir
                </Button>
                <Button
                  disabled={busy || !VOICE_COMMAND_WRITES_ENABLED || backend !== "ready"}
                  onClick={() => void confirm()}
                >
                  {busy ? "Guardando…" : "Confirmar y guardar"}
                </Button>
              </>
            ) : (
              <Button
                onClick={() => {
                  try {
                    commandPayload(draft);
                    setError("");
                    setReview(true);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Revisar antes de guardar
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

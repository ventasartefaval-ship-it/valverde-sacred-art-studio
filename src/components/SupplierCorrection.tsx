import {currency} from "@/lib/format";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  correctSupplierEntry,
  cancelSupplierAccount,
  type SupplierPayment,
} from "@/lib/supplier-payments";
import type { Purchase } from "@/lib/types";
import { useStore } from "@/lib/store";
import { toast } from "sonner";
export function SupplierCorrection({
  entry,
  account,
  onDone,
}: {
  entry?: SupplierPayment;
  account?: Purchase;
  onDone?: () => void;
}) {
  const { refresh, suppliers } = useStore();
  const [mode, setMode] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const open = (m: string) => {
    setMode(m);
    setAmount(String(entry?.correctedAmount ?? entry?.amount ?? 0));
    setReason("");
  };
  if (entry && !["historical", "payment"].includes(entry.kind)) return null;
  return (
    <>
      <div className="flex gap-1">
        {entry ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => open("Editar movimiento")}>
              Editar
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={entry.correctedAmount === 0}
              onClick={() => open("Eliminar duplicado")}
            >
              Eliminar duplicado
            </Button>
          </>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            disabled={!!account?.cancelledAt}
            onClick={() => open("Anular cuenta")}
          >
            {account?.cancelledAt ? "Anulada" : "Anular cuenta"}
          </Button>
        )}
      </div>
      <Dialog
        open={!!mode}
        onOpenChange={(v) => {
          if (!v && !busy) setMode("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode}</DialogTitle>
            <DialogDescription>
              La corrección conserva el registro original y deja constancia del motivo. Solo se
              aplicará al confirmar. Anular una cuenta libera su saldo pendiente; conserva los pagos
              y el costo de origen.
            </DialogDescription>
          </DialogHeader>
          {account && <p>{suppliers.find(s=>s.id===account.supplierId)?.name} · {account.concept} · Total {currency(account.total)} · Abonado {currency(account.paid)}</p>}
          {entry && <p>Movimiento {entry.date || "sin fecha"} · Importe actual {currency(entry.correctedAmount ?? entry.amount)}</p>}
          {mode === "Editar movimiento" && (
            <label>
              Importe correcto del movimiento
              <Input
                type="number"
                min="0"
                step="0.01"
                value={amount}
                disabled={busy}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
          )}
          <label>
            Motivo obligatorio
            <Input value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} />
          </label>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setMode("")}>
              Volver
            </Button>
            <Button
              disabled={
                busy ||
                reason.trim().length < 3 ||
                (mode === "Editar movimiento" &&
                  (!amount || !Number.isFinite(Number(amount)) || Number(amount) < 0))
              }
              onClick={async () => {
                setBusy(true);
                try {
                  if (entry)
                    await correctSupplierEntry(
                      entry.id,
                      mode === "Editar movimiento" ? Number(amount) : 0,
                      entry.correctedAmount ?? entry.amount,
                      reason.trim(),
                    );
                  else if (account)
                    await cancelSupplierAccount(
                      account.id,
                      account.paid,
                      account.total,
                      reason.trim(),
                    );
                  await refresh();
                  onDone?.();
                  setMode("");
                  toast.success("Corrección guardada; saldos actualizados");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "No se pudo guardar la corrección");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Guardando…" : "Confirmar corrección"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

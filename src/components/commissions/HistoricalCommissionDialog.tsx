import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useStore, uid } from "@/lib/store";
import {
  commissionCurrency,
  commissionMoney,
  validateHistoricalCommission,
} from "@/lib/commissions";
import type { HistoricalCommission } from "@/lib/types";

export function HistoricalCommissionDialog({ onClose }: { onClose: () => void }) {
  const { sellers, clients, projects, expenses, molds, laborEntries, addHistoricalCommission } =
    useStore();
  const [entry, setEntry] = useState<HistoricalCommission>(() => ({
    id: uid(),
    sellerId: "",
    clientId: "",
    projectId: "",
    clientReference: "",
    workReference: "",
    generatedOn: "",
    total: 0,
    openingPaid: 0,
    notes: "",
  }));
  const [total, setTotal] = useState("");
  const [paid, setPaid] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const next = {
    ...entry,
    total: total.trim() ? Number(total) : NaN,
    openingPaid: paid.trim() ? Number(paid) : NaN,
  };
  const balance =
    Number.isFinite(next.total) && Number.isFinite(next.openingPaid)
      ? commissionMoney(next.total - next.openingPaid)
      : null;
  const selectClass = "w-full rounded-sm border bg-background p-2 text-sm";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Registrar comisión pendiente</DialogTitle>
          <DialogDescription>
            Ingrese una comisión histórica ya generada que todavía no esté registrada. Puede guardar
            la obra y el cliente como referencia aunque no existan en el sistema.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const issue = validateHistoricalCommission(next, projects, sellers, {
              expenses,
              molds,
              laborEntries,
            });
            if (issue) {
              setError(issue);
              return;
            }
            setBusy(true);
            setError("");
            try {
              await addHistoricalCommission(next);
              toast.success("Comisión histórica registrada");
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : "No se pudo guardar la comisión.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="historical-seller">Vendedor</Label>
              <select
                id="historical-seller"
                required
                className={selectClass}
                value={entry.sellerId}
                onChange={(e) => setEntry({ ...entry, sellerId: e.target.value })}
              >
                <option value="">Seleccione un vendedor</option>
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="historical-client">Cliente relacionado (opcional)</Label>
              <select
                id="historical-client"
                className={selectClass}
                value={entry.clientId}
                onChange={(e) => {
                  const c = clients.find((c) => c.id === e.target.value);
                  setEntry({
                    ...entry,
                    clientId: e.target.value,
                    clientReference: c?.name || entry.clientReference,
                  });
                }}
              >
                <option value="">Sin cliente en el sistema</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="historical-client-ref">Nombre o referencia del cliente</Label>
              <Input
                id="historical-client-ref"
                value={entry.clientReference}
                onChange={(e) => setEntry({ ...entry, clientReference: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="historical-project">Obra o proyecto relacionado (opcional)</Label>
              <select
                id="historical-project"
                className={selectClass}
                value={entry.projectId}
                onChange={(e) => {
                  const p = projects.find((p) => p.id === e.target.value);
                  setEntry({
                    ...entry,
                    projectId: e.target.value,
                    workReference: p?.name || entry.workReference,
                  });
                }}
              >
                <option value="">Sin proyecto en el sistema</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="historical-work-ref">Nombre o referencia de la obra</Label>
              <Input
                id="historical-work-ref"
                value={entry.workReference}
                onChange={(e) => setEntry({ ...entry, workReference: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="historical-date">Fecha de generación</Label>
              <Input
                id="historical-date"
                required
                type="date"
                value={entry.generatedOn}
                onChange={(e) => setEntry({ ...entry, generatedOn: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="historical-total">Monto total generado (USD)</Label>
              <Input
                id="historical-total"
                required
                type="number"
                min="0.01"
                step="0.01"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="historical-paid">Abonos ya realizados (USD)</Label>
              <Input
                id="historical-paid"
                required
                type="number"
                min="0"
                step="0.01"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Saldo pendiente automático</Label>
              <p className="rounded-sm border p-2 text-gold" aria-live="polite">
                {balance === null ? "—" : commissionCurrency(balance)}
              </p>
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              Los abonos previos reducen este saldo inicial. No se contabilizan como pagos de hoy ni
              se les asigna una fecha de pago desconocida. La relación con una obra no vuelve a
              generar la comisión por porcentaje.
            </p>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="historical-notes">Observaciones</Label>
              <Textarea
                id="historical-notes"
                value={entry.notes}
                onChange={(e) => setEntry({ ...entry, notes: e.target.value })}
              />
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Guardando…" : "Guardar comisión pendiente"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

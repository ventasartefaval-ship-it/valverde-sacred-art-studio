import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { Project } from "@/lib/types";
import { useStore } from "@/lib/store";
import { useCommissionAdmin } from "@/lib/commission-access";
import { loadSalesPlanning, saveSaleDate } from "@/lib/sales-planning-repo";
import { proposedDelivery } from "@/lib/sales-planning";
import { commissionToday } from "@/lib/commissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
export function SaleRegistrationDialog({
  project,
  onClose,
  onSaved,
}: {
  project: Project;
  onClose: () => void;
  onSaved?: () => Promise<void>;
}) {
  const admin = useCommissionAdmin();
  const { refresh } = useStore();
  const [date, setDate] = useState("");
  const [promise, setPromise] = useState("");
  const [apply, setApply] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("Cargando fecha de venta…");
  const [registered, setRegistered] = useState(false);
  useEffect(() => {
    let alive = true;
    loadSalesPlanning()
      .then((d) => {
        if (!alive) return;
        const sale = d.dates.find((x) => x.project_id === project.id);
        setDate(sale?.sale_date || "");
        setRegistered(!!sale);
        setPromise(proposedDelivery(sale?.sale_date || ""));
        setError("");
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [project.id]);
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      await saveSaleDate(project.id, date, apply ? promise : null);
      await refresh();
      await onSaved?.();
      toast.success("Venta registrada en el mes correspondiente");
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo registrar");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{registered ? "Editar fecha de venta" : "Registrar venta"}</DialogTitle>
        </DialogHeader>
        <p>{project.name}</p>
        {error && <p role="alert">{error}</p>}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="block">
            Fecha real de venta
            <Input
              required
              type="date"
              max={commissionToday()}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setPromise(proposedDelivery(e.target.value));
              }}
            />
          </label>
          <p>
            Registrar esta fecha confirma la venta para las metas mensuales, sin duplicar el
            proyecto ni cambiar su estado de producción.
          </p>
          <p>
            Entrega sugerida: {proposedDelivery(date) || "Seleccione la fecha de venta"} · 50 días
            calendario.
          </p>
          <p>Fecha prometida actual: {project.promisedDate || "Sin registrar"}.</p>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} />
            Aplicar una fecha prometida al proyecto
          </label>
          {apply && (
            <label className="block">
              Fecha prometida (puede ajustarla)
              <Input
                type="date"
                required
                min={date}
                value={promise}
                onChange={(e) => setPromise(e.target.value)}
              />
            </label>
          )}
          <p className="text-xs text-muted-foreground">
            La entrega actual se conserva si no marca la opción anterior.
          </p>
          {!admin && <p>Se necesita la cuenta administradora para guardar la venta.</p>}
          <div className="flex gap-2">
            <Button variant="outline" type="button" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy || !admin || !!error}>
              {registered ? "Guardar cambios" : "Registrar venta"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

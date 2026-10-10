import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { useProjectManagement } from "@/lib/projects/use-project-management";
import { manageArtwork } from "@/lib/projects/repo";
import { projectCommissionCosts } from "@/lib/project-costs";
import { commissionGenerated } from "@/lib/commissions";
import { pendingQuality, type ArtworkStock } from "@/lib/projects/model";
import { currency, todayISO } from "@/lib/format";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
export function ArtworkInventory() {
  const store = useStore(),
    management = useProjectManagement();
  const [selling, setSelling] = useState(""),
    [buyer, setBuyer] = useState(""),
    [price, setPrice] = useState(0),
    [date, setDate] = useState(todayISO()),
    [busy, setBusy] = useState(false);
  async function change(id: string, state: ArtworkStock["state"]) {
    setBusy(true);
    try {
      await manageArtwork(
        id,
        state,
        management.stock.find((s) => s.project_id === id),
        state === "Vendida" ? { buyer, price, date } : undefined,
      );
      await Promise.all([management.refetch(), store.refresh()]);
      setSelling("");
      toast.success(
        state === "Vendida"
          ? "Venta registrada. Los cobros se registran una sola vez en el proyecto."
          : "Inventario de obras actualizado",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const own = store.projects.filter((p) => p.projectKind === "own");
  return (
    <section className="my-5 space-y-4 rounded border p-4">
      <h2 className="font-display text-xl">Obras de producción propia · Inventario y ventas</h2>
      {management.error && (
        <p role="alert" className="text-destructive">
          {management.error.message}
        </p>
      )}
      {!own.length && (
        <p className="text-sm text-muted-foreground">
          Clasifique explícitamente una obra como producción propia desde su proyecto para
          incorporarla aquí.
        </p>
      )}
      {own.map((p) => {
        const stock = management.stock.find((s) => s.project_id === p.id),
          cost = projectCommissionCosts(p, store).amount;
        const commission = commissionGenerated(p, store.sellers, store);
        const complete = ["Listo para entrega", "Entregado"].includes(p.status);
        const disabled = busy || management.isPending || !!management.error;
        return (
          <article key={p.id} className="space-y-2 rounded border p-3">
            <div className="flex flex-wrap justify-between gap-2">
              <Link to="/proyectos" search={{ proyecto: p.id }} className="font-medium underline">
                {p.name}
              </Link>
              <span>
                {stock?.state ??
                  (complete ? "Terminada · pendiente de incorporar" : "En producción")}
              </span>
            </div>
            <p className="text-sm">
              Costo real de fabricación: {currency(cost)}
              {stock ? ` · Costo al incorporar: ${currency(stock.cost_at_entry)}` : ""}
            </p>
            {stock?.state === "Vendida" && (
              <p className="text-sm">
                Comprador: {store.clients.find((c) => c.id === stock.buyer_id)?.name} · Venta:{" "}
                {currency(stock.sale_price ?? 0)} · Utilidad con costos registrados y comisión:{" "}
                {currency((stock.sale_price ?? 0) - cost - commission)}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {!stock && (
                <Button
                  size="sm"
                  disabled={disabled || !complete || pendingQuality(p).length > 0}
                  onClick={() => void change(p.id, "Terminada")}
                >
                  Incorporar obra terminada
                </Button>
              )}
              {stock && stock.state !== "Vendida" && (
                <>
                  {["Disponible", "Reservada"].map((state) => (
                    <Button
                      key={state}
                      size="sm"
                      variant="outline"
                      disabled={disabled || stock.state === state}
                      onClick={() => void change(p.id, state as ArtworkStock["state"])}
                    >
                      {state}
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    disabled={disabled}
                    onClick={() => {
                      setSelling(p.id);
                      setBuyer(p.clientId);
                      setPrice(p.price);
                      setDate(todayISO());
                    }}
                  >
                    Registrar venta
                  </Button>
                </>
              )}
              <Button size="sm" variant="outline" asChild>
                <Link to="/proyectos" search={{ proyecto: p.id, pestana: "gallery" }}>
                  Fotografías
                </Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/proyectos" search={{ proyecto: p.id, pestana: "costs" }}>
                  Costos y cobros
                </Link>
              </Button>
            </div>
            {!stock && complete && pendingQuality(p).length > 0 && (
              <p className="text-xs text-destructive">
                Complete el control de calidad en el proyecto antes de incorporar la obra.
              </p>
            )}
          </article>
        );
      })}
      <Dialog
        open={!!selling}
        onOpenChange={(open) => {
          if (!open && !busy) setSelling("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar venta de obra propia</DialogTitle>
            <DialogDescription>
              Conserva el proyecto y sus costos. No crea cobros automáticos.
            </DialogDescription>
          </DialogHeader>
          <label className="grid gap-1 text-sm">
            Comprador real
            <select
              value={buyer}
              onChange={(e) => setBuyer(e.target.value)}
              className="rounded border bg-background p-2"
            >
              <option value="">Seleccione cliente</option>
              {store.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.organization || c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Precio de venta
            <Input
              type="number"
              min={0.01}
              step="0.01"
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Fecha de venta
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <Button
            disabled={busy || !buyer || price <= 0 || !date}
            onClick={() => void change(selling, "Vendida")}
          >
            Confirmar venta
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}

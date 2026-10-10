import { SaleRegistrationDialog } from "@/components/SaleRegistrationDialog";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { useCommissionAdmin } from "@/lib/commission-access";
import { commissionToday, commissionCurrency as money } from "@/lib/commissions";
import { monthlySales, monthLabel, type SaleDate, type SalesTarget } from "@/lib/sales-planning";
import { loadSalesPlanning, saveSalesTarget } from "@/lib/sales-planning-repo";
export const Route = createFileRoute("/ventas")({
  head: () => ({ meta: [{ title: "Ventas y metas · Valverde Sacrum Manager" }] }),
  component: SalesRoute,
});
function SalesRoute() {
  const { authed } = useStore();
  return authed ? (
    <SalesPage />
  ) : (
    <AppShell title="Ventas y metas mensuales">
      <p>Inicia sesión para consultar ventas.</p>
    </AppShell>
  );
}
function SalesPage() {
  const { projects, clients, sellers, loading, loadError, authed } = useStore();
  const admin = useCommissionAdmin();
  const [month, setMonth] = useState(commissionToday().slice(0, 7));
  const [data, setData] = useState<{ dates: SaleDate[]; targets: SalesTarget[] }>({
    dates: [],
    targets: [],
  });
  const [error, setError] = useState("Cargando ventas y metas…");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const [dateForm, setDateForm] = useState<SaleDate | null>(null);
  const refresh = useCallback(async () => {
    try {
      setData(await loadSalesPlanning());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron leer las ventas");
    }
  }, []);
  useEffect(() => {
    if (authed) void refresh();
  }, [authed, refresh]);
  const goal = data.targets.find((t) => t.month === month)?.amount;
  const report = monthlySales(projects, data.dates, month, goal);
  const unavailable = loading || !!loadError || !!error;
  async function save(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      setTarget(null);
      setDateForm(null);
      toast.success("Datos de ventas guardados");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell
      title="Ventas y metas mensuales"
      subtitle="Valor de los proyectos vendidos, según su fecha de venta confirmada."
    >
      <div className="space-y-5">
        <div className="flex gap-3 flex-wrap items-end">
          <label>
            Mes de ventas
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </label>
          <Button
            disabled={!admin || unavailable || !month || busy}
            onClick={() => setTarget(goal ?? 0)}
          >
            Definir meta mensual
          </Button>
        </div>
        {unavailable && <p role="alert">{loadError || error || "Cargando proyectos…"}</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Meta mensual", goal == null ? "Sin definir" : money(goal)],
            ["Ventas del mes", money(report.sold)],
            ["Falta para la meta", report.remaining == null ? "Sin meta" : money(report.remaining)],
            [
              "Cumplimiento",
              report.percent == null ? "Sin meta" : `${report.percent.toFixed(1)} %`,
            ],
          ].map(([label, value]) => (
            <Card key={label}>
              <CardContent className="pt-5">
                <p>{label}</p>
                <strong className="text-xl">{unavailable ? "—" : value}</strong>
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Se cuenta una sola vez el valor de cada proyecto con venta confirmada, usando su fecha de
          venta registrada. No se suman cotizaciones ni préstamos; los proyectos sin fecha de venta
          quedan fuera. Esto representa ventas, no dinero cobrado. Las metas no se rellenan
          automáticamente.
        </p>
        <Card>
          <CardHeader>
            <CardTitle>
              Ventas de {monthLabel(month)} · {report.rows.length} proyectos
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {[
                    "Fecha de venta",
                    "Proyecto / obra",
                    "Cliente",
                    "Vendedor",
                    "Valor de venta",
                    "Acciones",
                  ].map((x) => (
                    <TableHead key={x}>{x}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {!unavailable &&
                  report.rows.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        {data.dates.find((d) => d.project_id === p.id)?.sale_date}
                      </TableCell>
                      <TableCell>
                        {p.name}
                        <p>{p.code}</p>
                      </TableCell>
                      <TableCell>
                        {clients.find((c) => c.id === p.clientId)?.name || "Sin cliente"}
                      </TableCell>
                      <TableCell>
                        {sellers.find((s) => s.id === p.sellerId)?.name || "Sin vendedor"}
                      </TableCell>
                      <TableCell>{money(p.price)}</TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!admin || busy}
                          onClick={() => {
                            const date =
                              data.dates.find((d) => d.project_id === p.id)?.sale_date || "";
                            setDateForm({ project_id: p.id, sale_date: date });
                          }}
                        >
                          Editar fecha de venta
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                {!unavailable && !report.rows.length && (
                  <TableRow>
                    <TableCell colSpan={6}>
                      No hay ventas con fecha registrada en este mes.
                    </TableCell>
                  </TableRow>
                )}
                <TableRow>
                  <TableCell colSpan={4}>Total del mes</TableCell>
                  <TableCell>{unavailable ? "—" : money(report.sold)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sin fecha de venta · {report.undated.length} proyectos</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-muted-foreground">
              Registra la fecha real para incluir estos proyectos en el mes correcto. No se utiliza
              su fecha de inicio como fecha de venta.
            </p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {["Proyecto / obra", "Cliente", "Valor", "Acción"].map((x) => (
                      <TableHead key={x}>{x}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!unavailable &&
                    report.undated.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>{p.name}</TableCell>
                        <TableCell>
                          {clients.find((c) => c.id === p.clientId)?.name || "Sin cliente"}
                        </TableCell>
                        <TableCell>{money(p.price)}</TableCell>
                        <TableCell>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!admin || busy}
                            onClick={() => {
                              setDateForm({ project_id: p.id, sale_date: "" });
                            }}
                          >
                            Registrar fecha de venta
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
        <Dialog
          open={target !== null}
          onOpenChange={(v) => {
            if (!v && !busy) setTarget(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Meta de {monthLabel(month)}</DialogTitle>
            </DialogHeader>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save(() => saveSalesTarget(month, target!));
              }}
            >
              <label>
                Meta de ventas (USD)
                <Input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={target ?? ""}
                  onChange={(e) => setTarget(Number(e.target.value))}
                />
              </label>
              <Button type="submit" disabled={busy || !admin}>
                Guardar meta
              </Button>
            </form>
          </DialogContent>
        </Dialog>
        {dateForm && projects.find((p) => p.id === dateForm.project_id) && (
          <SaleRegistrationDialog
            key={dateForm.project_id}
            project={projects.find((p) => p.id === dateForm.project_id)!}
            onClose={() => setDateForm(null)}
            onSaved={refresh}
          />
        )}
      </div>
    </AppShell>
  );
}

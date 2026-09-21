import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { currency } from "@/lib/format";
import { percent } from "@/lib/quote";
import { projectFinance, useStore } from "@/lib/store";
import { WORK_TYPES } from "@/lib/types";

export const Route = createFileRoute("/rentabilidad")({
  head: () => ({
    meta: [
      { title: "Rentabilidad · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Presupuesto contra costo real por obra, utilidad bruta y neta, comisiones comerciales y margen real del taller.",
      },
      { property: "og:title", content: "Rentabilidad · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Variación de costos en dólares y porcentaje, por obra, tipo de trabajo, cliente y período.",
      },
    ],
  }),
  component: RentabilidadPage,
});

function RentabilidadPage() {
  const { projects, expenses, molds, laborEntries, sellers, clients } = useStore();
  const [workType, setWorkType] = useState("todos");
  const [clientId, setClientId] = useState("todos");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [groupBy, setGroupBy] = useState<"obra" | "tipo" | "cliente">("obra");

  const rows = useMemo(
    () =>
      projects
        .filter((p) => workType === "todos" || p.workType === workType)
        .filter((p) => clientId === "todos" || p.clientId === clientId)
        .filter((p) => (!from || p.startDate >= from) && (!to || p.startDate <= to))
        .map((p) => projectFinance(p, expenses, molds, laborEntries, sellers))
        .sort((a, b) => b.netProfit - a.netProfit),
    [projects, expenses, molds, laborEntries, sellers, workType, clientId, from, to],
  );

  const clientName = (id: string) =>
    clients.find((c) => c.id === id)?.organization ?? "Sin cliente";

  const totals = rows.reduce(
    (acc, r) => ({
      sales: acc.sales + r.project.price,
      materials: acc.materials + r.materials,
      labor: acc.labor + r.labor,
      indirect: acc.indirect + r.indirect + r.moldShare,
      commission: acc.commission + r.commission,
      totalCost: acc.totalCost + r.totalCost,
      gross: acc.gross + r.grossProfit,
      net: acc.net + r.netProfit,
      estimated: acc.estimated + r.estimatedCost,
    }),
    {
      sales: 0,
      materials: 0,
      labor: 0,
      indirect: 0,
      commission: 0,
      totalCost: 0,
      gross: 0,
      net: 0,
      estimated: 0,
    },
  );

  const grouped = useMemo(() => {
    if (groupBy === "obra") return [];
    const map = new Map<string, { sales: number; cost: number; net: number }>();
    rows.forEach((r) => {
      const key = groupBy === "tipo" ? r.project.workType : clientName(r.project.clientId);
      const prev = map.get(key) ?? { sales: 0, cost: 0, net: 0 };
      map.set(key, {
        sales: prev.sales + r.project.price,
        cost: prev.cost + r.totalCost,
        net: prev.net + r.netProfit,
      });
    });
    return [...map.entries()].sort((a, b) => b[1].net - a[1].net);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, groupBy, clients]);

  return (
    <AppShell
      title="Rentabilidad"
      subtitle={`Venta ${currency(totals.sales)} · costo total ${currency(
        totals.totalCost,
      )} · utilidad neta ${currency(totals.net)}`}
    >
      <Card>
        <CardContent className="grid gap-4 px-5 sm:grid-cols-2 xl:grid-cols-5">
          <div className="space-y-2">
            <Label>Tipo de trabajo</Label>
            <Select value={workType} onValueChange={setWorkType}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {WORK_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Cliente</Label>
            <Select value={clientId} onValueChange={setClientId}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.organization}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Desde (inicio de obra)</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Hasta</Label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Ver por</Label>
            <Select
              value={groupBy}
              onValueChange={(v) => setGroupBy(v as "obra" | "tipo" | "cliente")}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="obra">Obra</SelectItem>
                <SelectItem value="tipo">Tipo de trabajo</SelectItem>
                <SelectItem value="cliente">Cliente</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Venta total", value: currency(totals.sales) },
          { label: "Costos de producción", value: currency(totals.materials) },
          { label: "Mano de obra", value: currency(totals.labor) },
          { label: "Costos indirectos y moldes", value: currency(totals.indirect) },
          { label: "Comisiones comerciales", value: currency(totals.commission) },
          { label: "Costo total", value: currency(totals.totalCost) },
          { label: "Utilidad bruta", value: currency(totals.gross) },
          {
            label: "Utilidad neta real",
            value: `${currency(totals.net)} · ${percent(
              totals.sales > 0 ? (totals.net / totals.sales) * 100 : 0,
            )}`,
          },
        ].map((x) => (
          <Card key={x.label} className="gap-0 py-5">
            <CardContent className="px-5">
              <p className="text-xs text-muted-foreground">{x.label}</p>
              <p className="font-display mt-2 text-2xl">{x.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {groupBy !== "obra" && (
        <Card className="mt-8">
          <CardHeader>
            <CardTitle className="font-display text-lg">
              Resumen por {groupBy === "tipo" ? "tipo de trabajo" : "cliente"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {grouped.map(([key, v]) => (
              <div
                key={key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{key}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    venta {currency(v.sales)} · costo total {currency(v.cost)} · margen{" "}
                    {percent(v.sales > 0 ? (v.net / v.sales) * 100 : 0)}
                  </p>
                </div>
                <p className="shrink-0 text-sm text-gold">{currency(v.net)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="mt-8 overflow-hidden">
        <CardHeader>
          <CardTitle className="font-display text-lg">
            Presupuesto contra costo real por obra
          </CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Obra</TableHead>
                  <TableHead className="text-right">Venta</TableHead>
                  <TableHead className="text-right">Materiales</TableHead>
                  <TableHead className="text-right">Mano de obra</TableHead>
                  <TableHead className="text-right">Molde</TableHead>
                  <TableHead className="text-right">Indirectos</TableHead>
                  <TableHead className="text-right">Comisiones</TableHead>
                  <TableHead className="text-right">Costo estimado</TableHead>
                  <TableHead className="text-right">Costo real</TableHead>
                  <TableHead className="text-right">Variación</TableHead>
                  <TableHead className="text-right">Utilidad bruta</TableHead>
                  <TableHead className="text-right">Utilidad neta</TableHead>
                  <TableHead className="text-right">Margen real</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.project.id}>
                    <TableCell className="max-w-56 truncate">
                      {r.project.name}
                      <span className="ml-2 text-xs text-muted-foreground">
                        {r.project.workType}
                      </span>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(r.project.price)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(r.materials)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(r.labor)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(r.moldShare)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(r.indirect)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(r.commission)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-muted-foreground">
                      {currency(r.estimatedCost)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(r.totalCost)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Badge
                        variant="outline"
                        className={
                          r.variance > 0
                            ? "border-destructive/50 text-xs text-destructive"
                            : "border-gold/60 text-xs text-gold"
                        }
                      >
                        {r.variance >= 0 ? "+" : ""}
                        {currency(r.variance)} · {percent(r.variancePercent)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(r.grossProfit)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-gold">
                      {currency(r.netProfit)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {percent(r.netMargin)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <p className="mt-6 text-xs text-muted-foreground">
        Los costos indirectos se estiman en 12% sobre materiales y mano de obra. Las comisiones se
        calculan solo sobre el dinero cobrado de cada obra.
      </p>
    </AppShell>
  );
}

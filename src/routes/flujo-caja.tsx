import { createFileRoute } from "@tanstack/react-router";
import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { currency, longDate, todayISO } from "@/lib/format";
import { clientReceivables } from "@/lib/receivables";
import { commissionCurrency as money } from "@/lib/commissions";
import { cashFlow, projectBalance, useStore } from "@/lib/store";

export const Route = createFileRoute("/flujo-caja")({
  head: () => ({
    meta: [
      { title: "Flujo de caja · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Flujo de caja del taller: dinero efectivamente cobrado y pagado, cuentas por cobrar y por pagar, comisiones pendientes y saldo del período.",
      },
      { property: "og:title", content: "Flujo de caja · Valverde Sacrum" },
      {
        property: "og:description",
        content:
          "Consulta de caja por día, semana, mes o rango personalizado, separada de la rentabilidad.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FlujoCajaPage,
});

type Preset = "hoy" | "semana" | "mes" | "rango";

function shiftISO(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function FlujoCajaPage() {
  const {
    projects,
    clients,
    loading,
    loadError,
    purchases,
    commissionPayments,
    sellers,
    historicalCommissions,
    expenses,
    molds,
    laborEntries,
  } = useStore();
  const receivables = useMemo(() => clientReceivables(projects, clients), [projects, clients]);
  const today = todayISO();

  const [preset, setPreset] = useState<Preset>("mes");
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);

  const range = useMemo(() => {
    if (preset === "hoy") return { from: today, to: today };
    if (preset === "semana") return { from: shiftISO(-6), to: today };
    if (preset === "mes") return { from: `${today.slice(0, 7)}-01`, to: today };
    return { from, to };
  }, [preset, from, to, today]);

  const flow = useMemo(
    () =>
      cashFlow(range, projects, purchases, commissionPayments, sellers, historicalCommissions, {
        expenses,
        molds,
        laborEntries,
      }),
    [
      range,
      projects,
      purchases,
      commissionPayments,
      sellers,
      historicalCommissions,
      expenses,
      molds,
      laborEntries,
    ],
  );

  const presets: { id: Preset; label: string }[] = [
    { id: "hoy", label: "Hoy" },
    { id: "semana", label: "Esta semana" },
    { id: "mes", label: "Este mes" },
    { id: "rango", label: "Rango personalizado" },
  ];

  return (
    <AppShell
      title="Flujo de caja"
      subtitle="Dinero realmente cobrado y pagado. El flujo de caja no es la utilidad."
    >
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="font-serif text-xl">Período consultado</CardTitle>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <Button
                  key={p.id}
                  size="sm"
                  variant={preset === p.id ? "default" : "outline"}
                  onClick={() => setPreset(p.id)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {preset === "rango" && (
              <div className="grid gap-4 sm:grid-cols-2 md:max-w-md">
                <div>
                  <Label className="text-xs uppercase tracking-widest text-muted-foreground">
                    Desde
                  </Label>
                  <Input
                    type="date"
                    className="mt-2"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-widest text-muted-foreground">
                    Hasta
                  </Label>
                  <Input
                    type="date"
                    className="mt-2"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </div>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              {longDate(flow.from)} — {longDate(flow.to)}
            </p>
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Stat
            label="Dinero efectivamente cobrado"
            value={currency(flow.collected)}
            hint="Pagos recibidos de clientes"
            icon={<ArrowUpRight className="h-4 w-4 text-emerald-700" />}
          />
          <Stat
            label="Dinero efectivamente pagado"
            value={currency(flow.paidOut)}
            hint={`Compras ${currency(flow.paidPurchases)} · comisiones ${currency(flow.paidCommissions)}`}
            icon={<ArrowDownLeft className="h-4 w-4 text-destructive" />}
          />
          <Stat
            label="Flujo de caja del período"
            value={currency(flow.net)}
            hint="Cobrado menos pagado (no es utilidad)"
            icon={<Wallet className="h-4 w-4 text-accent" />}
          />
          <Stat
            label="Cuentas por cobrar"
            value={currency(flow.receivable)}
            hint="Saldos de clientes"
          />
          <Stat
            label="Cuentas por pagar"
            value={currency(flow.payable)}
            hint="Saldos a proveedores"
          />
          <Stat
            label="Comisiones pendientes"
            value={currency(flow.pendingCommissions)}
            hint="Generadas solo sobre dinero cobrado"
          />
        </div>

        <Card id="cuentas-por-cobrar">
          <CardHeader>
            <CardTitle className="font-serif text-xl">Cuentas por cobrar por cliente</CardTitle>
            <p className="text-sm text-muted-foreground">
              Saldos actuales de todos los proyectos, independientes del período de caja. Los cobros
              se registran en cada proyecto.
            </p>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p role="status">Cargando cuentas por cobrar…</p>
            ) : loadError ? (
              <p role="alert">No se pudieron consultar los saldos. Actualice la página.</p>
            ) : (
              <>
                <p className="mb-4 text-xl font-semibold">
                  Total pendiente: {money(receivables.total)}
                </p>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Cliente</TableHead>
                        <TableHead>Venta total</TableHead>
                        <TableHead>Cobrado</TableHead>
                        <TableHead>Saldo pendiente</TableHead>
                        <TableHead>Proyectos</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {receivables.rows
                        .filter((r) => r.pending > 0)
                        .map((r) => (
                          <TableRow key={r.id}>
                            <TableCell>
                              {r.name}
                              {r.code && (
                                <span className="block text-xs text-muted-foreground">
                                  {r.code}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{money(r.sold)}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {money(r.collected)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap font-semibold">
                              {money(r.pending)}
                            </TableCell>
                            <TableCell>
                              <ul className="space-y-1">
                                {r.projects
                                  .filter((p) => projectBalance(p) > 0)
                                  .map((p) => (
                                    <li key={p.id}>
                                      {p.code || p.name}: {money(projectBalance(p))}
                                    </li>
                                  ))}
                              </ul>
                            </TableCell>
                          </TableRow>
                        ))}
                      {!receivables.rows.some((r) => r.pending > 0) && (
                        <TableRow>
                          <TableCell colSpan={5}>No hay saldos pendientes registrados.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
                <a href="/proyectos" className="mt-4 inline-block text-sm underline">
                  Ver proyectos y registrar cobros
                </a>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl">Movimientos del período</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead>Concepto</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {flow.entries.map((e, index) => (
                  <TableRow key={`${e.date}-${index}`}>
                    <TableCell className="whitespace-nowrap">{longDate(e.date)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{e.code ?? "—"}</TableCell>
                    <TableCell>{e.concept}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          e.kind === "Ingreso"
                            ? "border-emerald-700/40 bg-emerald-700/10 text-emerald-800"
                            : "border-destructive/40 bg-destructive/10 text-destructive"
                        }
                      >
                        {e.kind}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-medium">{currency(e.amount)}</TableCell>
                  </TableRow>
                ))}
                {flow.entries.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                      No hubo movimientos de caja en este período.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

function Stat({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center justify-between">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
          {icon}
        </div>
        <p className="mt-2 font-serif text-2xl">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

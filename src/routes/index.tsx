import { ProductionAlerts } from "@/components/projects/ProductionAlerts";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  ClipboardList,
  CalendarX,
  CircleDollarSign,
  FileText,
  HandCoins,
  Hammer,
  MessageCircle,
  Receipt,
  Truck,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { currency, longDate, todayISO } from "@/lib/format";
import { percent, quoteMath } from "@/lib/quote";
import {
  projectBalance,
  projectExpenses,
  projectPaidPercent,
  projectProgress,
  useMetrics,
  useStore,
} from "@/lib/store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Inicio · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Panel del taller Valverde Sacrum: seguimientos del día, dinero por cobrar, cotizaciones pendientes, entregas próximas y rentabilidad.",
      },
      { property: "og:title", content: "Inicio · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content:
          "Métricas del taller de arte sacro: cobros, obras en curso, cotizaciones y finanzas.",
      },
    ],
  }),
  component: Dashboard,
});

function Metric({
  label,
  value,
  icon: Icon,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  icon: React.ElementType;
  hint?: string;
  tone?: "default" | "gold" | "danger";
}) {
  return (
    <Card className="gap-0 py-5">
      <CardContent className="px-5">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-xs text-muted-foreground">{label}</p>
          <Icon
            className={
              tone === "gold"
                ? "size-4 shrink-0 text-gold"
                : tone === "danger"
                  ? "size-4 shrink-0 text-destructive"
                  : "size-4 shrink-0 text-muted-foreground"
            }
          />
        </div>
        <p className="font-display mt-3 text-2xl sm:text-3xl">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function Dashboard() {
  const { clients, expenses, quotes } = useStore();
  const m = useMetrics();
  const today = todayISO();

  const recentExpenses = [...expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const topProfit = m.profitability.filter((x) => x.project.price > 0).slice(0, 4);

  return (
    <AppShell
      title="Inicio"
      subtitle="Resumen del taller de arte sacro contemporáneo"
      actions={
        <Button asChild size="sm" variant="outline">
          <Link to="/valverde-ia">
            Valverde IA <ArrowUpRight className="size-4" />
          </Link>
        </Button>
      }
    >
      <ProductionAlerts />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Seguimientos para hoy"
          value={String(m.followUpsToday.length)}
          icon={CalendarClock}
          tone={m.overdueFollowUps > 0 ? "danger" : "default"}
          hint={
            m.overdueFollowUps > 0
              ? `${m.overdueFollowUps} con fecha vencida`
              : "Clientes por contactar"
          }
        />
        <Metric
          label="Dinero por cobrar"
          value={currency(m.receivable)}
          icon={Wallet}
          tone="gold"
          hint="Saldos pendientes de todas las obras"
        />
        <Metric
          label="Ingresos del mes"
          value={currency(m.incomeMonth)}
          icon={TrendingUp}
          tone="gold"
          hint="Pagos recibidos este mes"
        />
        <Metric
          label="Costos del mes"
          value={currency(m.costsMonth)}
          icon={TrendingDown}
          tone="danger"
          hint={`Materiales ${currency(m.expensesMonth)} · mano de obra ${currency(m.laborMonth)}`}
        />
        <Metric
          label="Utilidad estimada del mes"
          value={currency(m.netProfit)}
          icon={CircleDollarSign}
          hint="Cobros menos costos y comisiones del mes"
        />
        <Metric
          label="Proyectos activos"
          value={String(m.activeProjects)}
          icon={Hammer}
          hint="En proceso o listos para entrega"
        />
        <Metric
          label="Cotizaciones pendientes"
          value={String(m.pendingQuotes.length)}
          icon={FileText}
          hint={`Valor ${currency(
            m.pendingQuotes.reduce((s, q) => s + quoteMath(q).finalPrice, 0),
          )}`}
        />
        <Metric
          label="Ventas pendientes"
          value={String(m.pendingSales)}
          icon={Receipt}
          hint="Obras con saldo o en presupuesto"
        />
        <Metric
          label="Comisiones pendientes"
          value={currency(m.commissionPendingTotal)}
          icon={HandCoins}
          tone={m.commissionPendingTotal > 0 ? "danger" : "default"}
          hint="Generadas solo sobre dinero cobrado"
        />
        <Metric
          label="Comisiones pagadas"
          value={currency(m.commissionPaidTotal)}
          icon={HandCoins}
          hint={`De ${currency(m.commissionGeneratedTotal)} generadas`}
        />
        <Metric
          label="Entregas vencidas"
          value={String(m.overdueDeliveries.length)}
          icon={CalendarX}
          tone={m.overdueDeliveries.length > 0 ? "danger" : "default"}
          hint={
            m.overdueDeliveries.length > 0
              ? m.overdueDeliveries
                  .map((p) => p.name)
                  .slice(0, 2)
                  .join(" · ")
              : "Todas las obras al día"
          }
        />
        <Metric
          label="Alerta de stock bajo"
          value={String(m.lowStock.length)}
          icon={AlertTriangle}
          tone={m.lowStock.length > 0 ? "danger" : "default"}
          hint={
            m.lowStock.length > 0
              ? m.lowStock
                  .map((i) => i.material)
                  .slice(0, 2)
                  .join(" · ")
              : "Inventario con existencias suficientes"
          }
        />
        <Metric
          label="Cuentas por pagar"
          value={currency(m.payable)}
          icon={Truck}
          tone={m.payable > 0 ? "danger" : "default"}
          hint={
            m.overduePayableList.length > 0
              ? `${m.overduePayableList.length} compras vencidas`
              : "Saldos con proveedores"
          }
        />
        <Metric
          label="Flujo de caja del mes"
          value={currency(m.monthCash.net)}
          icon={Wallet}
          hint={`Cobrado ${currency(m.monthCash.collected)} · pagado ${currency(m.monthCash.paidOut)}`}
        />
        <Metric
          label="Etapas en proceso"
          value={String(m.stepsInProgress.length)}
          icon={ClipboardList}
          tone={m.stoppedSteps.length > 0 ? "danger" : "default"}
          hint={
            m.stoppedSteps.length > 0
              ? `${m.stoppedSteps.length} etapas detenidas`
              : "Órdenes de trabajo avanzando"
          }
        />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-1">
          <CardHeader>
            <CardTitle className="font-display text-lg">Seguimientos para hoy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {m.followUpsToday.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No hay seguimientos pendientes para hoy.
              </p>
            )}
            {m.followUpsToday.map((c) => (
              <div key={c.id} className="border-b border-border pb-4 last:border-0 last:pb-0">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{c.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.organization}</p>
                    <p className="mt-1 truncate text-xs text-gold">{c.interest}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {c.stage} ·{" "}
                      {c.nextFollowUp < today ? (
                        <span className="text-destructive">
                          vencido desde {longDate(c.nextFollowUp)}
                        </span>
                      ) : (
                        "programado para hoy"
                      )}
                    </p>
                  </div>
                  <Button asChild size="icon" variant="outline" className="shrink-0">
                    <a
                      href={`https://wa.me/${c.whatsapp}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Escribir por WhatsApp a ${c.name}`}
                    >
                      <MessageCircle className="size-4" />
                    </a>
                  </Button>
                </div>
              </div>
            ))}
            <Button asChild variant="ghost" size="sm" className="w-full">
              <Link to="/clientes">Ver todos los clientes</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="font-display text-lg">Proyectos en curso</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {m.activeProjectList.map((p) => {
              const client = clients.find((c) => c.id === p.clientId);
              return (
                <div key={p.id} className="border-b border-border pb-5 last:border-0 last:pb-0">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{p.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {client?.organization ?? "Sin cliente"} · entrega {longDate(p.dueDate)}
                      </p>
                    </div>
                    <Badge variant="outline" className="shrink-0 border-gold/60 text-xs">
                      {p.status}
                    </Badge>
                  </div>
                  <Progress value={projectProgress(p)} className="mt-3 h-1.5" />
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>Precio {currency(p.price)}</span>
                    <span>Saldo {currency(projectBalance(p))}</span>
                    <span>Pagado {projectPaidPercent(p)}%</span>
                    <span>Gastos {currency(projectExpenses(expenses, p.id))}</span>
                  </div>
                </div>
              );
            })}
            <Button asChild variant="ghost" size="sm" className="w-full">
              <Link to="/proyectos">Ver todos los proyectos</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-lg">Próximas entregas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {m.upcomingDeliveries.length === 0 && (
              <p className="text-sm text-muted-foreground">Sin entregas en los próximos 30 días.</p>
            )}
            {m.upcomingDeliveries.map((p) => (
              <div
                key={p.id}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
              >
                <Truck className="size-4 shrink-0 text-gold" />
                <div className="min-w-0">
                  <p className="truncate text-sm">{p.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{p.status}</p>
                </div>
                <p className="shrink-0 text-xs text-muted-foreground">{longDate(p.dueDate)}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-display text-lg">Cotizaciones pendientes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {m.pendingQuotes.length === 0 && (
              <p className="text-sm text-muted-foreground">No hay cotizaciones en proceso.</p>
            )}
            {m.pendingQuotes.map((q) => {
              const math = quoteMath(q);
              return (
                <div
                  key={q.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm">{q.workName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {q.code} · {q.status} · markup {percent(math.markup)}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm text-gold">{currency(math.finalPrice)}</p>
                </div>
              );
            })}
            <Button asChild variant="ghost" size="sm" className="w-full">
              <Link to="/cotizador">Abrir el cotizador</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-display text-lg">Rentabilidad por obra</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {topProfit.map((x) => (
              <div
                key={x.project.id}
                className="border-b border-border pb-3 last:border-0 last:pb-0"
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <p className="truncate text-sm">{x.project.name}</p>
                  <p className="shrink-0 text-sm text-gold">{currency(x.profit)}</p>
                </div>
                <p className="text-xs text-muted-foreground">
                  Costo real {currency(x.cost)} · margen {percent(x.margin)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="font-display text-lg">Movimientos recientes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {recentExpenses.map((e) => (
            <div
              key={e.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="truncate text-sm">{e.concept}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {longDate(e.date)} · {e.stage} · {e.category} · {e.quantity} {e.unit}
                </p>
              </div>
              <p className="shrink-0 text-sm text-destructive">-{currency(e.amount)}</p>
            </div>
          ))}
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to="/gastos">Ver costos y gastos</Link>
          </Button>
        </CardContent>
      </Card>

      <p className="mt-6 text-xs text-muted-foreground">
        {quotes.length} cotizaciones registradas · gasto total del taller{" "}
        {currency(m.totalExpenses)} · total cobrado {currency(m.totalCollected)}
      </p>
    </AppShell>
  );
}

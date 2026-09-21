import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  CalendarClock,
  CircleDollarSign,
  Hammer,
  MessageCircle,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { currency, longDate } from "@/lib/format";
import { projectBalance, projectExpenses, projectProgress, useMetrics, useStore } from "@/lib/store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Inicio · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Panel del taller Valverde Sacrum: ventas pendientes, dinero por cobrar, proyectos activos y resumen financiero.",
      },
      { property: "og:title", content: "Inicio · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Métricas del taller de arte sacro: cobros, obras en curso y finanzas del mes.",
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
  const { clients, projects, expenses } = useStore();
  const m = useMetrics();

  const upcoming = [...m.followUpsToday];
  const recentExpenses = [...expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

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
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Ventas pendientes"
          value={String(m.pendingSales)}
          icon={Receipt}
          hint="Obras con saldo o en presupuesto"
        />
        <Metric
          label="Dinero por cobrar"
          value={currency(m.receivable)}
          icon={Wallet}
          tone="gold"
          hint="Saldos pendientes de todas las obras"
        />
        <Metric
          label="Proyectos activos"
          value={String(m.activeProjects)}
          icon={Hammer}
          hint="En proceso o listos para entrega"
        />
        <Metric
          label="Seguimientos de hoy"
          value={String(m.followUpsToday.length)}
          icon={CalendarClock}
          hint="Clientes por contactar"
        />
        <Metric
          label="Ingresos del mes"
          value={currency(m.incomeMonth)}
          icon={TrendingUp}
          tone="gold"
        />
        <Metric
          label="Gastos del mes"
          value={currency(m.expensesMonth)}
          icon={TrendingDown}
          tone="danger"
        />
        <Metric
          label="Ganancia neta"
          value={currency(m.netProfit)}
          icon={CircleDollarSign}
          hint="Ingresos menos gastos del mes"
        />
        <Metric
          label="Total cobrado"
          value={currency(m.totalCollected)}
          icon={Wallet}
          hint="Anticipos y pagos recibidos"
        />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-1">
          <CardHeader>
            <CardTitle className="font-display text-lg">Seguimientos de hoy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {upcoming.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No hay seguimientos programados para hoy.
              </p>
            )}
            {upcoming.map((c) => (
              <div key={c.id} className="border-b border-border pb-4 last:border-0 last:pb-0">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{c.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.organization}</p>
                    <p className="mt-1 truncate text-xs text-gold">{c.interest}</p>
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

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="font-display text-lg">Movimientos recientes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {recentExpenses.map((e) => {
            const project = projects.find((p) => p.id === e.projectId);
            return (
              <div
                key={e.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{e.concept}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {longDate(e.date)} · {e.category} · {project?.name ?? "Sin obra"}
                  </p>
                </div>
                <p className="shrink-0 text-sm text-destructive">-{currency(e.amount)}</p>
              </div>
            );
          })}
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to="/gastos">Ver todos los gastos</Link>
          </Button>
        </CardContent>
      </Card>
    </AppShell>
  );
}

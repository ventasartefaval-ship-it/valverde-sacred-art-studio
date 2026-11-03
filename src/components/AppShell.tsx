import { AssistantDock } from "@/components/valverde/AssistantDock";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  FileText,
  NotebookPen,
  MapPin,
  LayoutDashboard,
  Users,
  Hammer,
  Receipt,
  Sparkle,
  BookOpen,
  Calculator,
  Boxes,
  ClipboardList,
  HandCoins,
  Images,
  PackageSearch,
  PieChart,
  Truck,
  Wallet,
  LogOut,
  Menu,
  MoreHorizontal,
  MessageSquare,
  CalendarClock,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { LoginScreen } from "@/components/LoginScreen";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";

const NAV = [
  { to: "/", label: "Inicio", icon: LayoutDashboard },
  { to: "/clientes", label: "Clientes", icon: Users },
  { to: "/crm", label: "CRM · Seguimiento de ventas", icon: Users },
  { to: "/seguimientos", label: "Seguimientos", icon: CalendarClock },
  { to: "/cotizador", label: "Cotizador", icon: Calculator },
  { to: "/ventas", label: "Ventas y metas", icon: Wallet },
  { to: "/proyectos", label: "Proyectos", icon: Hammer },
  { to: "/produccion", label: "Órdenes de Trabajo", icon: ClipboardList },
  { to: "/gastos", label: "Costos y Gastos", icon: Receipt },
  { to: "/proveedores", label: "Proveedores y Pagos", icon: Truck },
  { to: "/flujo-caja", label: "Flujo de Caja", icon: Wallet },
  { to: "/moldes", label: "Moldes y Fichas", icon: Boxes },
  { to: "/inventario", label: "Inventario", icon: PackageSearch },
  { to: "/modelos", label: "Modelos y Obras", icon: Images },
  { to: "/documentos", label: "Documentos", icon: FileText },
  { to: "/notas", label: "Notas y pendientes", icon: NotebookPen },
  { to: "/gestion-comercial", label: "Gestión comercial", icon: MapPin },
  { to: "/vendedores", label: "Vendedores y Comisiones", icon: HandCoins },
  { to: "/rentabilidad", label: "Rentabilidad", icon: PieChart },
  { to: "/valverde-ia", label: "Valverde IA", icon: Sparkle },
  { to: "/agente-meta-ads", label: "Agente Meta Ads", icon: MessageSquare },
  { to: "/cerebro-valverde", label: "Cerebro Valverde", icon: BookOpen },
] as const;

const BOTTOM_NAV = [
  { to: "/", label: "Inicio", icon: LayoutDashboard },
  { to: "/crm", label: "CRM", icon: Users },
  { to: "/cotizador", label: "Cotizador", icon: Calculator },
  { to: "/proyectos", label: "Proyectos", icon: Hammer },
] as const;

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("min-w-0", compact && "text-center")}>
      <p className="tracking-brand text-[0.6rem] text-muted-foreground">Valverde</p>
      <p className="font-display truncate text-xl leading-tight">Sacrum</p>
    </div>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="space-y-1">
      {NAV.map(({ to, label, icon: Icon }) => {
        const active = pathname === to;
        return (
          <Link
            key={to}
            to={to}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm transition-colors",
              active
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <Icon className={cn("size-4 shrink-0", active && "text-gold")} />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
  conversation = false,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  conversation?: boolean;
}) {
  const { authed, hydrated, logout, loading, loadError, refresh, userEmail } = useStore();
  const [openMenu, setOpenMenu] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  if (!hydrated) {
    return <div className="min-h-screen bg-background" />;
  }

  if (!authed) return <LoginScreen />;

  const moreActive = !BOTTOM_NAV.some((n) => n.to === pathname);

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col overflow-y-auto border-r border-border bg-sidebar px-5 py-7 lg:flex">
        <Brand />
        <div className="gold-rule mt-5 mb-6" />
        <NavLinks />
        <div className="mt-auto space-y-3">
          <div className="gold-rule" />
          {userEmail && <p className="truncate text-[0.7rem] text-muted-foreground">{userEmail}</p>}
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={logout}>
            <LogOut className="size-4" /> Salir
          </Button>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="lg:hidden">
              <Sheet open={openMenu} onOpenChange={setOpenMenu}>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Abrir menú">
                    <Menu className="size-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-72 overflow-y-auto bg-sidebar px-5 py-7">
                  <SheetTitle className="sr-only">Navegación</SheetTitle>
                  <Brand />
                  <div className="gold-rule mt-5 mb-6" />
                  <NavLinks onNavigate={() => setOpenMenu(false)} />
                  <div className="mt-8">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start"
                      onClick={logout}
                    >
                      <LogOut className="size-4" /> Salir
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-xl sm:text-2xl">{title}</h1>
              {subtitle && (
                <p className="truncate text-xs text-muted-foreground sm:text-sm">{subtitle}</p>
              )}
            </div>
            {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : <div />}
          </div>
        </header>

        <main
          className={
            conversation ? "px-3 py-4 pb-20 sm:px-6 lg:pb-6" : "px-4 pt-6 pb-44 sm:px-6 lg:pb-28"
          }
        >
          {loadError ? (
            <div className="mb-6 rounded-sm border border-destructive/40 bg-destructive/5 p-4">
              <p className="text-sm font-medium text-destructive">
                No se pudieron cargar los datos del taller
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{loadError}</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => void refresh()}>
                Reintentar
              </Button>
            </div>
          ) : loading ? (
            <p className="mb-6 text-xs text-muted-foreground">Cargando datos del taller…</p>
          ) : null}
          {children}
        </main>
      </div>

      {pathname !== "/valverde-ia" && pathname !== "/agente-meta-ads" && <AssistantDock />}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur lg:hidden">
        <div className="grid grid-cols-5">
          {BOTTOM_NAV.map(({ to, label, icon: Icon }) => {
            const active = pathname === to;
            return (
              <Link
                key={to}
                to={to}
                className={cn(
                  "flex flex-col items-center gap-1 py-2.5 text-[0.65rem]",
                  active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <Icon className={cn("size-5", active && "text-gold")} />
                <span className="truncate px-1">{label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setOpenMenu(true)}
            className={cn(
              "flex flex-col items-center gap-1 py-2.5 text-[0.65rem]",
              moreActive ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <MoreHorizontal className={cn("size-5", moreActive && "text-gold")} />
            <span className="truncate px-1">Más</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

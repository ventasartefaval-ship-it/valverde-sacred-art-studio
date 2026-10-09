import { useCommissionAdmin } from "@/lib/commission-access";
import { CommissionHistory } from "@/components/CommissionHistory";
import { RecordTable } from "@/components/RecordTable";
import { createFileRoute } from "@tanstack/react-router";
import { HandCoins, Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
import { Textarea } from "@/components/ui/textarea";
import { projectCommissionCosts } from "@/lib/project-costs";
import { longDate } from "@/lib/format";
import {
  sellerReport,
  commissionAccounts,
  commissionToday,
  commissionCurrency as currency,
  validateCommissionPayment,
  type CommissionAccount,
} from "@/lib/commissions";
import { HistoricalCommissionDialog } from "@/components/commissions/HistoricalCommissionDialog";
import {
  commissionGenerated,
  commissionPaid,
  commissionStatus,
  projectCollected,
  uid,
  useStore,
} from "@/lib/store";
import {
  PAYMENT_METHODS,
  type CommissionPayment,
  type PaymentMethod,
  type Seller,
} from "@/lib/types";

export const Route = createFileRoute("/vendedores")({
  head: () => ({
    meta: [
      { title: "Vendedores y Comisiones · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Comisiones sobre utilidad en proyectos nuevos, con reglas anteriores e históricos conservados.",
      },
      { property: "og:title", content: "Vendedores y Comisiones · Valverde Sacrum Manager" },
      {
        property: "og:description",
        content: "Chiara, Polanco y venta directa: comisión generada, pagada y pendiente por obra.",
      },
    ],
  }),
  component: VendedoresPage,
});

const emptySeller = (): Seller => ({
  id: uid("s"),
  name: "",
  role: "",
  commissionRate: 10,
  phone: "",
  notes: "",
});

function statusTone(status: string) {
  if (status === "Pagada") return "border-border text-muted-foreground";
  if (status === "Parcialmente pagada") return "border-gold text-gold";
  return "border-destructive/50 text-destructive";
}

function VendedoresPage() {
  const {
    sellers,
    projects,
    clients,
    quotes,
    commissionPayments,
    historicalCommissions,
    expenses,
    molds,
    laborEntries,
    loading,
    loadError,
    saveSeller,
    deleteSeller,
    addCommissionPayment,
    deleteCommissionPayment,
  } = useStore();

  const commissionAdmin = useCommissionAdmin();
  const [historicalOpen, setHistoricalOpen] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [editing, setEditing] = useState<Seller | null>(null);
  const [payment, setPayment] = useState<CommissionPayment | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"name" | "rate", string>>>({});

  const reports = useMemo(
    () =>
      sellers.map((s) =>
        sellerReport(s, projects, commissionPayments, sellers, historicalCommissions, {
          expenses,
          molds,
          laborEntries,
        }),
      ),
    [sellers, projects, commissionPayments, historicalCommissions, expenses, molds, laborEntries],
  );

  const accounts = useMemo(
    () =>
      commissionAccounts(projects, commissionPayments, sellers, historicalCommissions, {
        expenses,
        molds,
        laborEntries,
      }),
    [projects, commissionPayments, sellers, historicalCommissions, expenses, molds, laborEntries],
  );
  const pendingAccounts = accounts.filter(
    (a) => a.pending > 0 && sellers.some((s) => s.id === a.sellerId),
  );
  const selectedAccount = payment
    ? accounts.find(
        (a) =>
          a.key ===
          (payment.historicalCommissionId
            ? `historical:${payment.historicalCommissionId}`
            : `project:${payment.projectId}`),
      )
    : undefined;
  const openPayment = (sellerId = "", account?: CommissionAccount) => {
    const options = pendingAccounts.filter((a) => !sellerId || a.sellerId === sellerId);
    const chosen = account ?? (sellerId && options.length === 1 ? options[0] : undefined);
    setPaymentError("");
    setPayment({
      id: uid("cp"),
      sellerId: chosen?.sellerId || sellerId,
      projectId: chosen?.projectId || "",
      historicalCommissionId: chosen?.historicalCommissionId || "",
      date: commissionToday(),
      amount: chosen?.pending || 0,
      method: "Transferencia",
      note: "",
    });
  };
  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "Sin obra";
  const sellerName = (id: string) => sellers.find((s) => s.id === id)?.name ?? "Sin vendedor";

  const totalGenerated = reports.reduce((s, r) => s + r.generated, 0);
  const totalPaid = reports.reduce((s, r) => s + r.paid, 0);
  const totalPending = reports.reduce((s, r) => s + r.pending, 0);

  const submitSeller = () => {
    if (!editing) return;
    const next: Partial<Record<"name" | "rate", string>> = {};
    if (!editing.name.trim()) next.name = "Indique el nombre del vendedor.";
    if (editing.commissionRate < 0 || editing.commissionRate > 60)
      next.rate = "El porcentaje debe estar entre 0 y 60.";
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error("Revise los campos marcados");
      return;
    }
    saveSeller(editing);
    toast.success("Vendedor guardado", {
      description: `${editing.name} · ${editing.commissionRate}%`,
    });
    setEditing(null);
  };

  const submitPayment = async () => {
    if (!payment || paymentBusy) return;
    const issue = validateCommissionPayment(payment, accounts);
    if (issue) {
      setPaymentError(issue);
      return;
    }
    setPaymentBusy(true);
    setPaymentError("");
    try {
      await addCommissionPayment(payment);
      toast.success("Pago de comisión registrado", { description: currency(payment.amount) });
      setPayment(null);
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : "No se pudo guardar el pago.");
    } finally {
      setPaymentBusy(false);
    }
  };

  return (
    <AppShell
      title="Vendedores y Comisiones"
      subtitle={`Generadas ${currency(totalGenerated)} · pagadas ${currency(
        totalPaid,
      )} · pendientes ${currency(totalPending)}`}
      actions={
        <>
          <Button
            size="sm"
            variant="outline"
            aria-label="Pagar comisión"
            disabled={loading || !!loadError || paymentBusy || !pendingAccounts.length}
            onClick={() => openPayment()}
          >
            <HandCoins className="size-4" />{" "}
            <span className="hidden sm:inline">Pagar comisión</span>
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setErrors({});
              setEditing(emptySeller());
            }}
          >
            <UserPlus className="size-4" /> <span className="hidden sm:inline">Nuevo vendedor</span>
          </Button>
        </>
      }
    >
      <Card className="border-gold/40">
        <CardContent className="px-5">
          <p className="font-display text-lg">Regla de comisiones del taller</p>
          <p className="mt-1 text-sm text-muted-foreground">
            En proyectos nuevos, la comisión se calcula sobre la utilidad: valor de venta menos
            costos reales registrados = utilidad; sobre esa utilidad se aplica el porcentaje del
            vendedor. Se incluyen gastos, mano de obra y costo proporcional del molde asociado. No
            se usan estimados ni indirectos automáticos. Sin costos registrados, queda pendiente de
            costos. Si no hay ganancia, la comisión es cero. Las comisiones históricas mantienen sus
            importes manuales.
          </p>
        </CardContent>
      </Card>

      <CommissionHistory onPayment={openPayment} />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">Comisiones pendientes por vendedor</h2>
        <Button
          variant="outline"
          disabled={!commissionAdmin || loading || !!loadError || !sellers.length || paymentBusy}
          onClick={() => setHistoricalOpen(true)}
        >
          <Plus className="size-4" />
          Registrar comisión pendiente
        </Button>
      </div>
      {!sellers.length && (
        <p className="mt-3 text-sm text-muted-foreground">
          Registre un vendedor para ingresar sus comisiones pendientes.
        </p>
      )}
      <RecordTable
        label="Vendedores y comisiones"
        rows={reports}
        rowKey={(r) => r.seller.id}
        columns={[
          { title: "Vendedor", value: (r) => r.seller.name },
          { title: "Estado", value: (r) => r.status },
          { title: "Generada", value: (r) => currency(r.generated) },
          { title: "Pagada", value: (r) => currency(r.paid) },
          { title: "Pendiente", value: (r) => currency(r.pending) },
        ]}
        renderDetails={(r) => {
          const assignedClients = clients.filter((c) => c.sellerId === r.seller.id);
          const assignedQuotes = quotes.filter((q) => q.sellerId === r.seller.id);
          const progress =
            r.generated > 0 ? Math.round(((r.generated - r.pending) / r.generated) * 100) : 0;
          return (
            <Card key={r.seller.id}>
              <CardContent className="space-y-4 px-5">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="font-display truncate text-xl">{r.seller.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.seller.role}</p>
                    <p className="mt-1 text-xs text-gold">
                      Comisión {r.seller.commissionRate}% según la regla de cada obra ·{" "}
                      {r.seller.phone}
                    </p>
                  </div>
                  <Badge variant="outline" className={`shrink-0 text-xs ${statusTone(r.status)}`}>
                    {r.status}
                  </Badge>
                </div>

                <div className="gold-rule" />

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Clientes asignados</dt>
                    <dd>{assignedClients.length}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Cotizaciones</dt>
                    <dd>{assignedQuotes.length}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Obras asignadas</dt>
                    <dd>{r.projects.length}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Ventas asignadas</dt>
                    <dd>{currency(r.sales)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Dinero cobrado</dt>
                    <dd>{currency(r.collected)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Comisión generada</dt>
                    <dd>{currency(r.generated)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Comisión pagada</dt>
                    <dd>{currency(r.paid)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Comisión pendiente</dt>
                    <dd className="text-gold">{currency(r.pending)}</dd>
                  </div>
                </dl>

                <Progress value={Math.min(progress, 100)} className="h-1.5" />

                {r.projects.length > 0 && (
                  <ul className="space-y-2 text-xs">
                    {r.projects.map((p) => {
                      const gen = commissionGenerated(p, sellers, {
                        expenses,
                        molds,
                        laborEntries,
                      });
                      const costBasis = projectCommissionCosts(p, {
                        expenses,
                        molds,
                        laborEntries,
                      });
                      const paid = commissionPaid(p.id, commissionPayments);
                      return (
                        <li
                          key={p.id}
                          className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border pb-2 last:border-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate">{p.name}</p>
                            <p>
                              Comisión del proyecto: {p.commissionRate ?? r.seller.commissionRate}%
                            </p>
                            <p className="text-muted-foreground">
                              {p.commissionBasis === "profit"
                                ? costBasis.pendingCosts
                                  ? "Pendiente de costos reales"
                                  : `venta ${currency(p.price)} − costos reales ${currency(costBasis.amount)} = utilidad ${currency(p.price - costBasis.amount)}`
                                : `cobrado ${currency(projectCollected(p))}`}{" "}
                              · generada {currency(gen)} · pagada {currency(paid)} ·{" "}
                              {p.commissionBasis === "profit" && costBasis.pendingCosts
                                ? "Pendiente de costos"
                                : commissionStatus(gen, paid)}
                            </p>
                          </div>
                          <p className="shrink-0 text-gold">{currency(Math.max(gen - paid, 0))}</p>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setErrors({});
                      setEditing(r.seller);
                    }}
                  >
                    <Pencil className="size-4" /> Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={loading || !!loadError || paymentBusy || r.pending <= 0}
                    onClick={() => openPayment(r.seller.id)}
                  >
                    <HandCoins className="size-4" /> Pagar comisión
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={!commissionAdmin}
                    onClick={() => {
                      if (historicalCommissions.some((h) => h.sellerId === r.seller.id)) {
                        toast.error(
                          "Este vendedor tiene comisiones históricas registradas y debe conservarse.",
                        );
                        return;
                      }
                      deleteSeller(r.seller.id);
                      toast.success("Vendedor eliminado");
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        }}
      />

      <Card className="mt-8 overflow-hidden">
        <CardHeader>
          <CardTitle className="font-display text-lg">Comisiones históricas</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendedor / referencia</TableHead>
                  <TableHead>Generación</TableHead>
                  <TableHead className="text-right">Total generado</TableHead>
                  <TableHead className="text-right">Abonos previos</TableHead>
                  <TableHead className="text-right">Total pagado</TableHead>
                  <TableHead className="text-right">Saldo pendiente</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {historicalCommissions.map((h) => {
                  const account = accounts.find((a) => a.historicalCommissionId === h.id)!;
                  return (
                    <TableRow key={h.id}>
                      <TableCell>
                        <p>{sellerName(h.sellerId)}</p>
                        <p className="text-xs text-muted-foreground">
                          {h.clientReference ||
                            clients.find((c) => c.id === h.clientId)?.name ||
                            "Sin cliente relacionado"}
                        </p>
                        <p className="text-xs">
                          {h.workReference ||
                            (h.projectId ? projectName(h.projectId) : "Sin obra relacionada")}
                        </p>
                        {h.notes && (
                          <p className="max-w-72 whitespace-pre-wrap text-xs text-muted-foreground">
                            {h.notes}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{longDate(h.generatedOn)}</TableCell>
                      <TableCell className="text-right">{currency(account.generated)}</TableCell>
                      <TableCell className="text-right">{currency(h.openingPaid)}</TableCell>
                      <TableCell className="text-right">{currency(account.paid)}</TableCell>
                      <TableCell className="text-right text-gold">
                        {currency(account.pending)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={statusTone(account.status)}>
                          {account.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={paymentBusy || account.pending <= 0 || loading || !!loadError}
                          onClick={() => openPayment(h.sellerId, account)}
                        >
                          Pagar comisión
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!historicalCommissions.length && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-muted-foreground">
                      No hay comisiones históricas registradas.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card className="mt-8 overflow-hidden">
        <CardHeader>
          <CardTitle className="font-display text-lg">Pagos de comisión registrados</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>Proyecto</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead>Forma de pago</TableHead>
                  <TableHead>Observación</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {commissionPayments.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell className="whitespace-nowrap">{longDate(x.date)}</TableCell>
                    <TableCell>{sellerName(x.sellerId)}</TableCell>
                    <TableCell className="max-w-56 truncate text-muted-foreground">
                      {x.historicalCommissionId
                        ? `Histórica · ${historicalCommissions.find((h) => h.id === x.historicalCommissionId)?.workReference || "Sin obra"}`
                        : projectName(x.projectId)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {currency(x.amount)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {x.method}
                    </TableCell>
                    <TableCell className="max-w-56 truncate text-muted-foreground">
                      {x.note}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Eliminar pago de comisión"
                        className="text-destructive hover:text-destructive"
                        disabled={!commissionAdmin || paymentBusy}
                        onClick={async () => {
                          setPaymentBusy(true);
                          try {
                            await deleteCommissionPayment(x.id);
                            toast.success("Pago de comisión eliminado");
                          } catch (err) {
                            toast.error(
                              err instanceof Error ? err.message : "No se pudo eliminar el pago.",
                            );
                          } finally {
                            setPaymentBusy(false);
                          }
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {editing && sellers.some((s) => s.id === editing.id)
                ? "Editar vendedor"
                : "Nuevo vendedor"}
            </DialogTitle>
            <DialogDescription>
              El porcentaje se aplica a la utilidad en proyectos nuevos. Las obras anteriores
              conservan su regla sobre cobros.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="grid gap-4">
              <div className="space-y-2">
                <Label>Nombre</Label>
                <Input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  aria-invalid={!!errors.name}
                />
                {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              </div>
              <div className="space-y-2">
                <Label>Función</Label>
                <Input
                  value={editing.role}
                  placeholder="Gestión comercial"
                  onChange={(e) => setEditing({ ...editing, role: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Comisión por defecto (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={60}
                  step="0.5"
                  disabled={!commissionAdmin}
                  value={editing.commissionRate}
                  onChange={(e) =>
                    setEditing({ ...editing, commissionRate: Number(e.target.value) })
                  }
                  aria-invalid={!!errors.rate}
                />
                {errors.rate && <p className="text-xs text-destructive">{errors.rate}</p>}
              </div>
              <div className="space-y-2">
                <Label>Teléfono</Label>
                <Input
                  value={editing.phone}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Observaciones</Label>
                <Textarea
                  rows={2}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={submitSeller}>Guardar vendedor</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {historicalOpen && <HistoricalCommissionDialog onClose={() => setHistoricalOpen(false)} />}

      <Dialog open={!!payment} onOpenChange={(o) => !o && !paymentBusy && setPayment(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Pago de comisión</DialogTitle>
            <DialogDescription>
              Registre el pago realizado al vendedor sobre comisiones ya generadas.
            </DialogDescription>
          </DialogHeader>
          {payment && (
            <fieldset disabled={paymentBusy} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="commission-payment-seller">Vendedor</Label>
                <Select
                  value={payment.sellerId}
                  disabled={paymentBusy}
                  onValueChange={(v) =>
                    setPayment({
                      ...payment,
                      sellerId: v,
                      projectId: "",
                      historicalCommissionId: "",
                      amount: 0,
                    })
                  }
                >
                  <SelectTrigger id="commission-payment-seller" className="w-full">
                    <SelectValue placeholder="Seleccione" />
                  </SelectTrigger>
                  <SelectContent>
                    {sellers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="commission-payment-target">Comisión / obra</Label>
                <select
                  id="commission-payment-target"
                  className="w-full rounded-sm border bg-background p-2 text-sm"
                  value={selectedAccount?.key || ""}
                  onChange={(e) => {
                    const account = accounts.find((a) => a.key === e.target.value);
                    setPayment({
                      ...payment,
                      projectId: account?.projectId || "",
                      historicalCommissionId: account?.historicalCommissionId || "",
                      amount: account?.pending || 0,
                    });
                  }}
                >
                  <option value="">Seleccione una comisión pendiente</option>
                  {pendingAccounts
                    .filter((a) => a.sellerId === payment.sellerId)
                    .map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.historicalCommissionId ? "Histórica · " : "Obra · "}
                        {a.label} · saldo {currency(a.pending)}
                      </option>
                    ))}
                </select>
              </div>
              <p className="text-sm text-gold sm:col-span-2">
                Saldo disponible:{" "}
                {selectedAccount ? currency(selectedAccount.pending) : "Seleccione una comisión"}.
                Puede registrar un abono parcial.
              </p>
              <div className="space-y-2">
                <Label htmlFor="commission-payment-date">Fecha</Label>
                <Input
                  id="commission-payment-date"
                  type="date"
                  value={payment.date}
                  onChange={(e) => setPayment({ ...payment, date: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="commission-payment-amount">Monto (USD)</Label>
                <Input
                  type="number"
                  id="commission-payment-amount"
                  min={0.01}
                  step="0.01"
                  max={selectedAccount?.pending}
                  value={payment.amount}
                  onChange={(e) => setPayment({ ...payment, amount: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-2">
                <Label>Forma de pago</Label>
                <Select
                  value={payment.method}
                  onValueChange={(v) => setPayment({ ...payment, method: v as PaymentMethod })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Observación</Label>
                <Input
                  value={payment.note}
                  onChange={(e) => setPayment({ ...payment, note: e.target.value })}
                />
              </div>
            </fieldset>
          )}
          {paymentError && (
            <p role="alert" className="text-sm text-destructive">
              {paymentError}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" disabled={paymentBusy} onClick={() => setPayment(null)}>
              Cancelar
            </Button>
            <Button
              disabled={paymentBusy || loading || !!loadError}
              onClick={() => void submitPayment()}
            >
              <Plus className="size-4" /> {paymentBusy ? "Guardando…" : "Registrar pago"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

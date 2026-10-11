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
import { currency, longDate, todayISO } from "@/lib/format";
import { sellerReport } from "@/lib/commissions";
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
          "Comisiones del taller generadas solo sobre el dinero efectivamente cobrado, con pagos de comisión e informes por vendedor.",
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
    saveSeller,
    deleteSeller,
    addCommissionPayment,
    deleteCommissionPayment,
  } = useStore();

  const [editing, setEditing] = useState<Seller | null>(null);
  const [payment, setPayment] = useState<CommissionPayment | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"name" | "rate", string>>>({});

  const reports = useMemo(
    () => sellers.map((s) => sellerReport(s, projects, commissionPayments, sellers)),
    [sellers, projects, commissionPayments],
  );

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
    toast.success("Vendedor guardado", { description: `${editing.name} · ${editing.commissionRate}%` });
    setEditing(null);
  };

  const submitPayment = () => {
    if (!payment) return;
    if (payment.amount <= 0) {
      toast.error("El monto de la comisión debe ser mayor a cero");
      return;
    }
    if (!payment.sellerId || !payment.projectId) {
      toast.error("Seleccione vendedor y proyecto");
      return;
    }
    addCommissionPayment(payment);
    toast.success("Pago de comisión registrado", { description: currency(payment.amount) });
    setPayment(null);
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
            onClick={() =>
              setPayment({
                id: uid("cp"),
                sellerId: sellers[0]?.id ?? "",
                projectId: projects[0]?.id ?? "",
                date: todayISO(),
                amount: 0,
                method: "Transferencia",
                note: "",
              })
            }
          >
            <HandCoins className="size-4" /> <span className="hidden sm:inline">Pagar comisión</span>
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
            La comisión se genera únicamente sobre el dinero <strong>efectivamente cobrado</strong>,
            nunca sobre el saldo pendiente. Ejemplo: obra de {currency(3000)} al 15% — si el cliente
            paga {currency(1000)} se genera {currency(150)}; cuando paga {currency(2000)} más, se
            generan {currency(300)} adicionales. Es un costo comercial, distinto de los costos de
            producción.
          </p>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        {reports.map((r) => {
          const assignedClients = clients.filter((c) => c.sellerId === r.seller.id);
          const assignedQuotes = quotes.filter((q) => q.sellerId === r.seller.id);
          const progress = r.generated > 0 ? Math.round((r.paid / r.generated) * 100) : 0;
          return (
            <Card key={r.seller.id}>
              <CardContent className="space-y-4 px-5">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="font-display truncate text-xl">{r.seller.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.seller.role}</p>
                    <p className="mt-1 text-xs text-gold">
                      Comisión {r.seller.commissionRate}% sobre cobros · {r.seller.phone}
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

                <Progress value={progress} className="h-1.5" />

                {r.projects.length > 0 && (
                  <ul className="space-y-2 text-xs">
                    {r.projects.map((p) => {
                      const gen = commissionGenerated(p, sellers);
                      const paid = commissionPaid(p.id, commissionPayments);
                      return (
                        <li
                          key={p.id}
                          className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border pb-2 last:border-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate">{p.name}</p>
                            <p className="truncate text-muted-foreground">
                              cobrado {currency(projectCollected(p))} · generada {currency(gen)} ·
                              pagada {currency(paid)} · {commissionStatus(gen, paid)}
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
                    onClick={() =>
                      setPayment({
                        id: uid("cp"),
                        sellerId: r.seller.id,
                        projectId: r.projects[0]?.id ?? projects[0]?.id ?? "",
                        date: todayISO(),
                        amount: Math.round(r.pending),
                        method: "Transferencia",
                        note: "",
                      })
                    }
                  >
                    <HandCoins className="size-4" /> Pagar comisión
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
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
        })}
      </div>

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
                      {projectName(x.projectId)}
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
                        onClick={() => {
                          deleteCommissionPayment(x.id);
                          toast.success("Pago de comisión eliminado");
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
              El porcentaje se aplica solo al dinero cobrado de cada obra.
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

      <Dialog open={!!payment} onOpenChange={(o) => !o && setPayment(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Pago de comisión</DialogTitle>
            <DialogDescription>
              Registre el pago realizado al vendedor sobre comisiones ya generadas.
            </DialogDescription>
          </DialogHeader>
          {payment && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Vendedor</Label>
                <Select
                  value={payment.sellerId}
                  onValueChange={(v) => setPayment({ ...payment, sellerId: v })}
                >
                  <SelectTrigger className="w-full">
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
                <Label>Proyecto</Label>
                <Select
                  value={payment.projectId}
                  onValueChange={(v) => setPayment({ ...payment, projectId: v })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Seleccione" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Fecha</Label>
                <Input
                  type="date"
                  value={payment.date}
                  onChange={(e) => setPayment({ ...payment, date: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Monto (USD)</Label>
                <Input
                  type="number"
                  min={0}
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
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPayment(null)}>
              Cancelar
            </Button>
            <Button onClick={submitPayment}>
              <Plus className="size-4" /> Registrar pago
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

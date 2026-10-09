import { SupplierPaymentHistory } from "@/components/SupplierPaymentHistory";
import { recordSupplierPayment } from "@/lib/supplier-payments";
import { localToday } from "@/lib/valverde/financial-query";
import { RecordTable } from "@/components/RecordTable";
import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, Trash2, Truck } from "lucide-react";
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
import {
  accountsPayable,
  overduePayables,
  purchaseBalance,
  purchaseStatus,
  uid,
  useStore,
} from "@/lib/store";
import type { Purchase, PurchaseStatus, Supplier } from "@/lib/types";

export const Route = createFileRoute("/proveedores")({
  head: () => ({
    meta: [
      { title: "Proveedores y cuentas por pagar · Valverde Sacrum Manager" },
      {
        name: "description",
        content:
          "Proveedores del taller, compras por obra, valores pagados, saldos pendientes, fechas de vencimiento y estado de cada cuenta por pagar.",
      },
      { property: "og:title", content: "Proveedores y cuentas por pagar · Valverde Sacrum" },
      {
        property: "og:description",
        content: "Control de compras y saldos con proveedores de resina, pigmentos y transporte.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProveedoresPage,
});

const statusTone: Record<PurchaseStatus, string> = {
  Pendiente: "border-destructive/40 bg-destructive/10 text-destructive",
  "Pago parcial": "border-accent/60 bg-accent/10 text-accent-foreground",
  Pagado: "border-emerald-700/40 bg-emerald-700/10 text-emerald-800",
};

const emptySupplier = (): Supplier => ({
  id: uid("sup"),
  code: "",
  name: "",
  company: "",
  phone: "",
  supplies: "",
  notes: "",
});

const emptyPurchase = (): Purchase => ({
  id: uid("com"),
  code: "",
  supplierId: "",
  projectId: "",
  date: todayISO(),
  concept: "",
  total: 0,
  paid: 0,
  dueDate: todayISO(),
  notes: "",
});

function ProveedoresPage() {
  const {
    suppliers,
    purchases,
    projects,
    saveSupplier,
    deleteSupplier,
    savePurchase,
    deletePurchase,
    refresh,
  } = useStore();

  const [paymentAccount, setPaymentAccount] = useState<Purchase | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(localToday());
  const [paymentNote, setPaymentNote] = useState("");
  const [paying, setPaying] = useState(false);
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"todas" | PurchaseStatus>("todas");

  const supplierName = (id: string) =>
    suppliers.find((s) => s.id === id)?.company ?? suppliers.find((s) => s.id === id)?.name ?? "—";
  const projectName = (id: string) =>
    id ? (projects.find((p) => p.id === id)?.name ?? "Compra general") : "Compra general";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return purchases
      .filter((c) => (statusFilter === "todas" ? true : purchaseStatus(c) === statusFilter))
      .filter((c) =>
        q
          ? `${c.code} ${c.concept} ${supplierName(c.supplierId)} ${projectName(c.projectId)}`
              .toLowerCase()
              .includes(q)
          : true,
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [purchases, query, statusFilter, suppliers, projects]);

  const payable = accountsPayable(purchases);
  const overdue = overduePayables(purchases);
  const totalPurchases = purchases.reduce((s, c) => s + c.total, 0);
  const totalPaid = purchases.reduce((s, c) => s + c.paid, 0);

  const submitSupplier = () => {
    if (!supplier) return;
    if (!supplier.name.trim()) {
      toast.error("Indique el nombre del proveedor");
      return;
    }
    saveSupplier(supplier);
    setSupplier(null);
    toast.success("Proveedor guardado");
  };

  const submitPurchase = () => {
    if (!purchase) return;
    if (!purchase.supplierId) {
      toast.error("Seleccione el proveedor");
      return;
    }
    if (!purchase.concept.trim() || purchase.total <= 0) {
      toast.error("Indique el concepto y un total mayor a cero");
      return;
    }
    if (purchase.total < purchase.paid) {
      toast.error("El total no puede ser menor a los abonos registrados");
      return;
    }
    savePurchase(purchase);
    setPurchase(null);
    toast.success("Compra registrada");
  };

  return (
    <AppShell
      title="Proveedores y cuentas por pagar"
      subtitle={`${suppliers.length} proveedores · saldo por pagar ${currency(payable)} · ${overdue.length} compras vencidas`}
    >
      <div className="space-y-6">
        <SupplierPaymentHistory revision={purchases} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSupplier(emptySupplier())}>
            <Plus className="mr-2 h-4 w-4" /> Proveedor
          </Button>
          <Button onClick={() => setPurchase(emptyPurchase())}>
            <Plus className="mr-2 h-4 w-4" /> Compra
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Cuentas por pagar"
            value={currency(payable)}
            hint="Saldo vigente a proveedores"
          />
          <Stat
            label="Compras vencidas"
            value={String(overdue.length)}
            hint="Saldos fuera de plazo"
          />
          <Stat
            label="Total comprado"
            value={currency(totalPurchases)}
            hint="Histórico de compras"
          />
          <Stat
            label="Pagado a proveedores"
            value={currency(totalPaid)}
            hint="Salida real de dinero"
          />
        </div>

        <Card>
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="font-serif text-xl">Cuentas por pagar</CardTitle>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por código, concepto u obra"
                className="sm:w-72"
              />
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
              >
                <SelectTrigger className="sm:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todos los estados</SelectItem>
                  <SelectItem value="Pendiente">Pendiente</SelectItem>
                  <SelectItem value="Pago parcial">Pago parcial</SelectItem>
                  <SelectItem value="Pagado">Pagado</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead>Concepto</TableHead>
                  <TableHead>Obra</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Pagado</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead>Vence</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {c.code}
                    </TableCell>
                    <TableCell>{supplierName(c.supplierId)}</TableCell>
                    <TableCell className="max-w-[16rem]">
                      {c.concept}
                      {(c.sourceCostId || c.sourceLaborId) && (
                        <p className="text-xs text-muted-foreground">
                          Vinculada a costo · automática
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{projectName(c.projectId)}</TableCell>
                    <TableCell className="text-right">{currency(c.total)}</TableCell>
                    <TableCell className="text-right">{currency(c.paid)}</TableCell>
                    <TableCell className="text-right font-medium">
                      {currency(purchaseBalance(c))}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {c.dueDate ? longDate(c.dueDate) : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={statusTone[purchaseStatus(c)]}>
                        {purchaseStatus(c)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={c.paid >= c.total || !c.supplierId}
                          onClick={() => {
                            setPaymentAccount(c);
                            setPaymentAmount("");
                            setPaymentDate(localToday());
                            setPaymentNote("");
                          }}
                        >
                          Registrar abono
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => setPurchase(c)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          disabled={!!(c.sourceCostId || c.sourceLaborId)}
                          title={
                            c.sourceCostId || c.sourceLaborId
                              ? "Cuenta vinculada: gestione el costo de origen"
                              : undefined
                          }
                          onClick={() => {
                            deletePurchase(c.id);
                            toast.success("Compra eliminada");
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={10} className="py-8 text-center text-muted-foreground">
                      No hay compras que coincidan con la búsqueda.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-serif text-xl">
              <Truck className="h-4 w-4 text-accent" /> Proveedores
            </CardTitle>
          </CardHeader>
          <RecordTable
            label="Proveedores"
            rows={suppliers}
            rowKey={(s) => s.id}
            columns={[
              { title: "Proveedor", value: (s) => s.company || s.name },
              { title: "Contacto", value: (s) => s.name },
              { title: "Teléfono", value: (s) => s.phone },
              { title: "Suministros", value: (s) => s.supplies },
              {
                title: "Saldo pendiente",
                value: (s) =>
                  currency(accountsPayable(purchases.filter((c) => c.supplierId === s.id))),
              },
            ]}
            renderDetails={(s) => {
              const own = purchases.filter((c) => c.supplierId === s.id);
              const balance = accountsPayable(own);
              return (
                <div key={s.id} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground">{s.code}</p>
                      <p className="font-medium">{s.company || s.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {s.name} · {s.phone}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" onClick={() => setSupplier(s)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          deleteSupplier(s.id);
                          toast.success("Proveedor eliminado");
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <p className="mt-3 text-sm">{s.supplies}</p>
                  {s.notes && <p className="mt-1 text-sm text-muted-foreground">{s.notes}</p>}
                  <p className="mt-3 text-sm">
                    <span className="text-muted-foreground">Saldo pendiente: </span>
                    <span className="font-medium">{currency(balance)}</span>
                    <span className="text-muted-foreground"> · {own.length} compras</span>
                  </p>
                </div>
              );
            }}
          />
        </Card>
      </div>

      <Dialog
        open={!!paymentAccount}
        onOpenChange={(open) => {
          if (!open && !paying) setPaymentAccount(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar abono realizado</DialogTitle>
            <DialogDescription>
              Registra el monto y la fecha real del pago. El abono descuenta el saldo una sola vez.
            </DialogDescription>
          </DialogHeader>
          <p>
            {paymentAccount?.concept} · Saldo{" "}
            {currency(paymentAccount ? purchaseBalance(paymentAccount) : 0)}
          </p>
          <Field label="Monto del abono">
            <Input
              type="number"
              min="0.01"
              step="0.01"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              disabled={paying}
            />
          </Field>
          <Field label="Fecha real del pago">
            <Input
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              disabled={paying}
            />
          </Field>
          <Field label="Observaciones">
            <Input
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              disabled={paying}
            />
          </Field>
          <DialogFooter>
            <Button
              disabled={paying || !paymentDate || !(Number(paymentAmount) > 0)}
              onClick={async () => {
                if (!paymentAccount || paying) return;
                if (!paymentAccount.supplierId) {
                  toast.error("Seleccione el proveedor de esta cuenta antes de registrar el abono");
                  return;
                }
                setPaying(true);
                try {
                  await recordSupplierPayment(
                    paymentAccount.id,
                    Number(paymentAmount),
                    paymentDate,
                    paymentNote,
                    paymentAccount.paid,
                  );
                  setPaymentAccount(null);
                  toast.success("Abono registrado correctamente");
                  await refresh();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "No se pudo registrar el abono");
                } finally {
                  setPaying(false);
                }
              }}
            >
              {paying ? "Guardando…" : "Guardar abono"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Proveedor */}
      <Dialog open={!!supplier} onOpenChange={(open) => !open && setSupplier(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Proveedor</DialogTitle>
            <DialogDescription>Datos de contacto y suministros.</DialogDescription>
          </DialogHeader>
          {supplier && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre">
                <Input
                  value={supplier.name}
                  onChange={(e) => setSupplier({ ...supplier, name: e.target.value })}
                />
              </Field>
              <Field label="Empresa">
                <Input
                  value={supplier.company}
                  onChange={(e) => setSupplier({ ...supplier, company: e.target.value })}
                />
              </Field>
              <Field label="Teléfono">
                <Input
                  value={supplier.phone}
                  onChange={(e) => setSupplier({ ...supplier, phone: e.target.value })}
                  placeholder="+593..."
                />
              </Field>
              <Field label="Materiales o servicios">
                <Input
                  value={supplier.supplies}
                  onChange={(e) => setSupplier({ ...supplier, supplies: e.target.value })}
                />
              </Field>
              <Field label="Observaciones" className="sm:col-span-2">
                <Textarea
                  rows={3}
                  value={supplier.notes}
                  onChange={(e) => setSupplier({ ...supplier, notes: e.target.value })}
                />
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSupplier(null)}>
              Cancelar
            </Button>
            <Button onClick={submitSupplier}>Guardar proveedor</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Compra */}
      <Dialog open={!!purchase} onOpenChange={(open) => !open && setPurchase(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Compra</DialogTitle>
            <DialogDescription>
              El estado se calcula solo: pendiente, pago parcial o pagado.
            </DialogDescription>
          </DialogHeader>
          {purchase && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Proveedor">
                <Select
                  disabled={!!(purchase.sourceCostId || purchase.sourceLaborId)}
                  value={purchase.supplierId}
                  onValueChange={(v) => setPurchase({ ...purchase, supplierId: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccione" />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.company || s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Obra asociada">
                <Select
                  disabled={!!(purchase.sourceCostId || purchase.sourceLaborId)}
                  value={purchase.projectId || "ninguna"}
                  onValueChange={(v) =>
                    setPurchase({ ...purchase, projectId: v === "ninguna" ? "" : v })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguna">Compra general</SelectItem>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Concepto" className="sm:col-span-2">
                <Input
                  disabled={!!(purchase.sourceCostId || purchase.sourceLaborId)}
                  value={purchase.concept}
                  onChange={(e) => setPurchase({ ...purchase, concept: e.target.value })}
                />
              </Field>
              <Field label="Fecha">
                <Input
                  type="date"
                  disabled={!!(purchase.sourceCostId || purchase.sourceLaborId)}
                  value={purchase.date}
                  onChange={(e) => setPurchase({ ...purchase, date: e.target.value })}
                />
              </Field>
              <Field label="Fecha de vencimiento">
                <Input
                  type="date"
                  value={purchase.dueDate}
                  onChange={(e) => setPurchase({ ...purchase, dueDate: e.target.value })}
                />
              </Field>
              <Field label="Total (USD)">
                <Input
                  type="number"
                  min={0}
                  disabled={!!(purchase.sourceCostId || purchase.sourceLaborId)}
                  value={purchase.total}
                  onChange={(e) => setPurchase({ ...purchase, total: Number(e.target.value) })}
                />
              </Field>
              <Field label="Valor pagado (USD)">
                <Input type="number" min={0} value={purchase.paid} readOnly />
              </Field>
              <Field label="Observaciones" className="sm:col-span-2">
                <Textarea
                  rows={3}
                  value={purchase.notes}
                  onChange={(e) => setPurchase({ ...purchase, notes: e.target.value })}
                />
              </Field>
              <p className="sm:col-span-2 text-sm text-muted-foreground">
                El total pagado se actualiza desde «Registrar abono», con proveedor y fecha real.
                Saldo pendiente: {currency(Math.max(purchase.total - purchase.paid, 0))} · estado{" "}
                {purchaseStatus(purchase)}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPurchase(null)}>
              Cancelar
            </Button>
            <Button onClick={submitPurchase}>Guardar compra</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
        <p className="mt-2 font-serif text-2xl">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <Label className="text-xs uppercase tracking-widest text-muted-foreground">{label}</Label>
      <div className="mt-2">{children}</div>
    </div>
  );
}

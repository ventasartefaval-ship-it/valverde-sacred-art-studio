import { useState } from "react";
import { toast } from "sonner";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { commissionCurrency as money, commissionToday } from "@/lib/commissions";
import {
  loanBalance,
  loanSummary,
  loanMovements,
  type Loan,
  type LoanData,
  type LoanPayment,
} from "@/lib/loans";
import { saveLoan, addLoanPayment } from "@/lib/loans-repo";
import { useCommissionAdmin } from "@/lib/commission-access";
import { paymentPeriod, type PaymentPeriod } from "@/lib/payment-history";
export function LoansPanel({
  data,
  refresh,
  error,
}: {
  data: LoanData;
  refresh: () => Promise<void>;
  error: string;
}) {
  const admin = useCommissionAdmin();
  const [period, setPeriod] = useState<PaymentPeriod>("Este mes");
  const [from, setFrom] = useState(commissionToday());
  const [to, setTo] = useState(commissionToday());
  const range = paymentPeriod(period, from, to);
  const summary = loanSummary(data);
  const movements = range.error ? [] : loanMovements(data, range.from, range.to);
  const [form, setForm] = useState<Loan | null>(null);
  const [editing, setEditing] = useState(false);
  const [payment, setPayment] = useState<LoanPayment | null>(null);
  const [voidLoan, setVoidLoan] = useState<Loan | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      setForm(null);
      setPayment(null);
      setVoidLoan(null);
      toast.success("Movimiento guardado correctamente");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }
  const selected = data.loans.find((l) => l.id === payment?.loan_id);
  const bal = selected ? loanBalance(selected, data.payments) : null;
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Capital e intereses separados. Los saldos son actuales; el filtro afecta los movimientos.
        Anular corrige un registro erróneo y excluye sus movimientos de caja, conservando su
        historial. Un préstamo saldado queda cancelado automáticamente.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Pendiente por devolver", money(summary.payable)],
          ["Pendiente por cobrar", money(summary.receivable)],
          ["Préstamos activos", summary.active],
          ["Préstamos cancelados", summary.settled],
        ].map(([label, value]) => (
          <Card key={label}>
            <CardContent className="pt-5">
              <p>{label}</p>
              <strong className="text-xl">{error ? "—" : value}</strong>
            </CardContent>
          </Card>
        ))}
      </div>
      <Button
        disabled={!admin || busy || !!error}
        onClick={() => {
          setEditing(false);
          setForm({
            id: crypto.randomUUID(),
            direction: "received",
            person: "",
            date: commissionToday(),
            principal: 0,
            interest: 0,
            concept: "",
            due_date: null,
            voided: false,
            void_reason: "",
          });
        }}
      >
        Registrar préstamo
      </Button>
      {!admin && <p>Solo la cuenta administradora puede registrar, editar o anular préstamos.</p>}
      <Card>
        <CardHeader>
          <CardTitle>Préstamos recibidos y otorgados</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {[
                  "Persona / concepto",
                  "Tipo",
                  "Fecha / devolución prevista",
                  "Capital",
                  "Intereses acordados",
                  "Abonado",
                  "Saldo",
                  "Estado / acciones",
                ].map((x) => (
                  <TableHead key={x}>{x}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.loans.map((l) => {
                const b = loanBalance(l, data.payments);
                return (
                  <TableRow key={l.id}>
                    <TableCell>
                      {l.person}
                      <p>{l.concept}</p>
                      <details>
                        <summary>Historial de abonos</summary>
                        {data.payments
                          .filter((p) => p.loan_id === l.id)
                          .map((p) => (
                            <p key={p.id}>
                              {p.date} · Capital {money(p.principal)} · Intereses{" "}
                              {money(p.interest)} · {p.note}
                            </p>
                          ))}
                        {!data.payments.some((p) => p.loan_id === l.id) && <p>Sin abonos.</p>}
                      </details>
                      {l.voided && <p>Anulado: {l.void_reason}</p>}
                    </TableCell>
                    <TableCell>{l.direction === "received" ? "Recibido" : "Otorgado"}</TableCell>
                    <TableCell>
                      {l.date}
                      <p>{l.due_date || "Sin fecha prevista"}</p>
                    </TableCell>
                    <TableCell>{money(l.principal)}</TableCell>
                    <TableCell>{money(l.interest)}</TableCell>
                    <TableCell>{money(b.paid)}</TableCell>
                    <TableCell>{money(b.pending)}</TableCell>
                    <TableCell>
                      <p>{l.voided ? "Anulado" : b.pending === 0 ? "Cancelado" : "Activo"}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={!admin || busy || l.voided || b.pending <= 0}
                          onClick={() =>
                            setPayment({
                              id: crypto.randomUUID(),
                              loan_id: l.id,
                              date: commissionToday(),
                              principal: 0,
                              interest: 0,
                              note: "",
                            })
                          }
                        >
                          Registrar abono
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!admin || busy || l.voided}
                          onClick={() => {
                            setEditing(true);
                            setForm({ ...l });
                          }}
                        >
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!admin || busy || l.voided}
                          onClick={() => {
                            setVoidLoan(l);
                            setReason("");
                          }}
                        >
                          Anular
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {!data.loans.length && (
                <TableRow>
                  <TableCell colSpan={8}>No hay préstamos registrados.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Movimientos de préstamos</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {(["Hoy", "Esta semana", "Este mes", "Personalizado"] as PaymentPeriod[]).map((p) => (
              <Button
                variant={period === p ? "default" : "outline"}
                key={p}
                onClick={() => setPeriod(p)}
              >
                {p}
              </Button>
            ))}
          </div>
          {period === "Personalizado" && (
            <div className="flex gap-3 flex-wrap mt-3">
              <label>
                Fecha inicial
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label>
                Fecha final
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
          )}
          {range.error ? (
            <p role="alert">{range.error}</p>
          ) : (
            <>
              <p className="my-3">
                {range.from} — {range.to} · Entradas{" "}
                {money(
                  movements.filter((m) => m.kind === "Ingreso").reduce((s, m) => s + m.amount, 0),
                )}{" "}
                · Salidas{" "}
                {money(
                  movements.filter((m) => m.kind === "Egreso").reduce((s, m) => s + m.amount, 0),
                )}
              </p>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {[
                        "Fecha",
                        "Persona / concepto",
                        "Tipo",
                        "Capital / intereses",
                        "Importe",
                      ].map((x) => (
                        <TableHead key={x}>{x}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movements.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>{m.date}</TableCell>
                        <TableCell>{m.concept}</TableCell>
                        <TableCell>{m.kind}</TableCell>
                        <TableCell>{m.part}</TableCell>
                        <TableCell>{money(m.amount)}</TableCell>
                      </TableRow>
                    ))}
                    {!movements.length && (
                      <TableRow>
                        <TableCell colSpan={5}>No hay movimientos en este período.</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      <Dialog
        open={!!form}
        onOpenChange={(v) => {
          if (!v && !busy) setForm(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar" : "Registrar"} préstamo</DialogTitle>
          </DialogHeader>
          {form && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => saveLoan(form, editing));
              }}
            >
              <label className="block">
                Tipo
                <select
                  className="block border rounded p-2 w-full"
                  value={form.direction}
                  onChange={(e) =>
                    setForm({ ...form, direction: e.target.value as Loan["direction"] })
                  }
                >
                  <option value="received">Recibido: me prestan dinero</option>
                  <option value="granted">Otorgado: presto dinero</option>
                </select>
              </label>
              <label className="block">
                Persona o entidad
                <Input
                  required
                  value={form.person}
                  onChange={(e) => setForm({ ...form, person: e.target.value })}
                />
              </label>
              <label className="block">
                Fecha real del préstamo
                <Input
                  type="date"
                  required
                  max={commissionToday()}
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </label>
              <label className="block">
                Capital (USD)
                <Input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={form.principal}
                  onChange={(e) => setForm({ ...form, principal: Number(e.target.value) })}
                />
              </label>
              <label className="block">
                Intereses acordados totales (USD, no porcentaje)
                <Input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={form.interest}
                  onChange={(e) => setForm({ ...form, interest: Number(e.target.value) })}
                />
              </label>
              <label className="block">
                Concepto
                <Input
                  value={form.concept}
                  onChange={(e) => setForm({ ...form, concept: e.target.value })}
                />
              </label>
              <label className="block">
                Devolución prevista (opcional)
                <Input
                  type="date"
                  min={form.date}
                  value={form.due_date || ""}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value || null })}
                />
              </label>
              <Button disabled={busy || !admin} type="submit">
                Guardar préstamo
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!payment}
        onOpenChange={(v) => {
          if (!v && !busy) setPayment(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar abono · {selected?.person}</DialogTitle>
          </DialogHeader>
          {payment && bal && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => addLoanPayment(payment));
              }}
            >
              <p>
                Saldo de capital {money(bal.principalPending)} · Intereses{" "}
                {money(bal.interestPending)}
              </p>
              <label className="block">
                Fecha real del abono
                <Input
                  type="date"
                  required
                  min={selected?.date}
                  max={commissionToday()}
                  value={payment.date}
                  onChange={(e) => setPayment({ ...payment, date: e.target.value })}
                />
              </label>
              <label className="block">
                Abono a capital (USD)
                <Input
                  type="number"
                  required
                  min="0"
                  max={bal.principalPending}
                  step="0.01"
                  value={payment.principal}
                  onChange={(e) => setPayment({ ...payment, principal: Number(e.target.value) })}
                />
              </label>
              <label className="block">
                Intereses pagados (USD)
                <Input
                  type="number"
                  required
                  min="0"
                  max={bal.interestPending}
                  step="0.01"
                  value={payment.interest}
                  onChange={(e) => setPayment({ ...payment, interest: Number(e.target.value) })}
                />
              </label>
              <label className="block">
                Observación
                <Input
                  value={payment.note}
                  onChange={(e) => setPayment({ ...payment, note: e.target.value })}
                />
              </label>
              <Button
                type="submit"
                disabled={busy || !admin || payment.principal + payment.interest <= 0}
              >
                Guardar abono
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!voidLoan}
        onOpenChange={(v) => {
          if (!v && !busy) setVoidLoan(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anular préstamo · {voidLoan?.person}</DialogTitle>
          </DialogHeader>
          <p>
            Esto excluirá el préstamo y sus abonos de los saldos y del flujo de caja. Use esta
            acción únicamente para corregir un registro erróneo. Se conserva la auditoría.
          </p>
          <label>
            Motivo obligatorio
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <Button
            variant="destructive"
            disabled={busy || !admin || !reason.trim()}
            onClick={() =>
              voidLoan &&
              void run(() => saveLoan({ ...voidLoan, voided: true, void_reason: reason }, true))
            }
          >
            Confirmar anulación
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

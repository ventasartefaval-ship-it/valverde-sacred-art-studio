import { loadCommissionAudit } from "@/lib/commission-access";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { commissionHistory } from "@/lib/commission-history";
import { paymentPeriod, type PaymentPeriod } from "@/lib/payment-history";
import { commissionToday, rateOf, type CommissionAccount } from "@/lib/commissions";
import { longDate } from "@/lib/format";
import { commissionCurrency as currency } from "@/lib/commissions";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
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
export function CommissionHistory({
  onPayment,
}: {
  onPayment: (sellerId: string, account: CommissionAccount) => void;
}) {
  const [audit, setAudit] = useState<Awaited<ReturnType<typeof loadCommissionAudit>>>([]);
  const [auditError, setAuditError] = useState("");
  const data = useStore();
  const [period, setPeriod] = useState<PaymentPeriod>("Esta semana");
  const [start, setStart] = useState(commissionToday());
  const [end, setEnd] = useState(commissionToday());
  const range = paymentPeriod(period, start, end);
  const report = commissionHistory(data, range.from, range.to);
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Historial de abonos de comisiones</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {(["Hoy", "Esta semana", "Este mes", "Personalizado"] as PaymentPeriod[]).map((p) => (
            <Button
              key={p}
              variant={p === period ? "default" : "outline"}
              aria-pressed={p === period}
              onClick={() => setPeriod(p)}
            >
              {p}
            </Button>
          ))}
        </div>
        {period === "Personalizado" && (
          <div className="flex flex-wrap gap-4">
            <label>
              Fecha inicial
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label>
              Fecha final
              <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
        )}
        {data.loading ? (
          <p>Cargando comisiones…</p>
        ) : data.loadError ? (
          <p role="alert">{data.loadError}</p>
        ) : range.error ? (
          <p role="alert">{range.error}</p>
        ) : (
          <>
            <p>
              Total abonado del {range.from} al {range.to}:{" "}
              <strong>{currency(report.total)}</strong>
            </p>
            <p className="text-sm text-muted-foreground">
              Se filtra por fecha real de abono, en Guayaquil. Históricos sin fecha:{" "}
              {currency(report.undated)}; excluidos del período. Los saldos son actuales.
            </p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vendedor</TableHead>
                    <TableHead>Proyecto / obra</TableHead>
                    <TableHead>Fecha del abono</TableHead>
                    <TableHead>Abono</TableHead>
                    <TableHead>Saldo de comisión</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{r.seller}</TableCell>
                      <TableCell>{r.project}</TableCell>
                      <TableCell>{longDate(r.date)}</TableCell>
                      <TableCell>{currency(r.amount)}</TableCell>
                      <TableCell>
                        {r.pending == null ? "No disponible" : currency(r.pending)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!report.rows.length && (
                    <TableRow>
                      <TableCell colSpan={5}>No hay abonos registrados en este período.</TableCell>
                    </TableRow>
                  )}
                  <TableRow>
                    <TableCell colSpan={3}>Total general</TableCell>
                    <TableCell>{currency(report.total)}</TableCell>
                    <TableCell>Saldo no acumulable por abono</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
            <h3 className="font-medium">Cada comisión y su historial completo</h3>
            {report.accounts
              .filter((a) => a.sellerId)
              .map((a) => {
                const project = data.projects.find((p) => p.id === a.projectId);
                const history = data.historicalCommissions.find(
                  (h) => h.id === a.historicalCommissionId,
                );
                const payments = data.commissionPayments
                  .filter((p) =>
                    a.historicalCommissionId
                      ? p.historicalCommissionId === a.historicalCommissionId
                      : !p.historicalCommissionId && p.projectId === a.projectId,
                  )
                  .sort((a, b) => b.date.localeCompare(a.date));
                return (
                  <details className="border rounded-md p-3" key={a.key}>
                    <summary className="cursor-pointer">
                      {data.sellers.find((s) => s.id === a.sellerId)?.name} · {a.historicalCommissionId ? "Histórica" : "Proyecto"} · {a.label} · Total{" "}
                      {currency(a.generated)} · Abonado {currency(a.paid)} · Saldo{" "}
                      {currency(a.pending)}
                    </summary>
                    <div className="space-y-3 pt-3">
                      <p>
                        {project
                          ? `Comisión del proyecto: ${rateOf(project, data.sellers)} % ${project.commissionBasis === "profit" ? "sobre utilidad real" : "(regla histórica sobre cobros)"}`
                          : "Comisión histórica de importe manual"}
                      </p>
                      <Button
                        variant="outline"
                        disabled={a.pending <= 0 || data.loading || !!data.loadError}
                        onClick={() => onPayment(a.sellerId, a)}
                      >
                        Registrar abono
                      </Button>
                      {!!history?.openingPaid && (
                        <p>
                          Abonos anteriores sin fecha individual: {currency(history.openingPaid)}.
                        </p>
                      )}
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Fecha real</TableHead>
                              <TableHead>Importe</TableHead>
                              <TableHead>Observación</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {payments.map((p) => (
                              <TableRow key={p.id}>
                                <TableCell>{p.date ? longDate(p.date) : "Sin fecha"}</TableCell>
                                <TableCell>{currency(p.amount)}</TableCell>
                                <TableCell>{p.note}</TableCell>
                              </TableRow>
                            ))}
                            {!payments.length && (
                              <TableRow>
                                <TableCell colSpan={3}>
                                  Sin abonos individuales registrados.
                                </TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  </details>
                );
              })}
          </>
        )}
        <details
          onToggle={(e) => {
            if (e.currentTarget.open)
              loadCommissionAudit()
                .then(setAudit)
                .catch((e) => setAuditError(e.message));
          }}
        >
          <summary className="cursor-pointer">Historial de auditoría</summary>
          {auditError && <p role="alert">{auditError}</p>}
          <p className="text-sm text-muted-foreground">
            Porcentajes, importes y eliminaciones requieren administrador. Auditoría disponible
            desde la activación de este control.
          </p>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Usuario</TableHead>
                  <TableHead>Registro</TableHead>
                  <TableHead>Cambio</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {audit.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      {new Date(a.created_at).toLocaleString("es-EC", {
                        timeZone: "America/Guayaquil",
                      })}
                    </TableCell>
                    <TableCell>{a.actor_email || a.actor_id}</TableCell>
                    <TableCell>
                      {a.entity} · {a.record_id}
                    </TableCell>
                    <TableCell>
                      {a.action}
                      <details>
                        <summary>Ver valores anteriores y nuevos</summary>
                        <pre className="max-w-sm overflow-auto text-xs">
                          {JSON.stringify({ antes: a.before_data, despues: a.after_data }, null, 2)}
                        </pre>
                      </details>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

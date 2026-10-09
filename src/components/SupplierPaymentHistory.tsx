import { SupplierCorrection } from "./SupplierCorrection";
import { useEffect, useState } from "react";
import { loadAll, type StoreData } from "@/lib/supabase-repo";
import { loadSupplierPayments } from "@/lib/supplier-payments";
import { paymentHistory, paymentPeriod, type PaymentPeriod } from "@/lib/payment-history";
import { localToday } from "@/lib/valverde/financial-query";
import { currency, longDate } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
export function SupplierPaymentHistory({ revision }: { revision: unknown }) {
  const [period, setPeriod] = useState<PaymentPeriod>("Esta semana");
  const [start, setStart] = useState(localToday());
  const [end, setEnd] = useState(localToday());
  const [data, setData] = useState<StoreData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([loadAll(), loadSupplierPayments()])
      .then(([d, p]) => {
        if (active) setData({ ...d, supplierPayments: p });
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "No se pudo consultar el historial de pagos.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision, retry]);
  const range = paymentPeriod(period, start, end);
  const report =
    data && !range.error && range.from && range.to
      ? paymentHistory(data, range.from, range.to)
      : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Historial de pagos</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2" aria-label="Período del historial">
          {(["Hoy", "Esta semana", "Este mes", "Personalizado"] as PaymentPeriod[]).map((p) => (
            <Button
              key={p}
              variant={period === p ? "default" : "outline"}
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
            >
              {p}
            </Button>
          ))}
          <Button variant="ghost" disabled={loading} onClick={() => setRetry((r) => r + 1)}>
            Actualizar
          </Button>
        </div>
        {period === "Personalizado" && (
          <div className="flex flex-wrap gap-4">
            <label className="text-sm">
              Fecha inicial
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="text-sm">
              Fecha final
              <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          Fechas de pago en Guayaquil. El saldo pendiente es el actual, de todas las fechas.
        </p>
        {range.error && <p role="alert">{range.error}</p>}
        {loading ? (
          <p role="status">Consultando pagos…</p>
        ) : error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : report?.error ? (
          <p role="alert">{report.error}</p>
        ) : (
          report && (
            <>
              <p className="font-semibold">
                Total abonos fechados: {currency(report.total)} · {report.suppliers.length}{" "}
                proveedores · {range.from} al {range.to}
              </p>
              {report.warning && <p className="text-sm text-muted-foreground">{report.warning}</p>}
              {!report.rows.length ? (
                <p>No se encontraron pagos con fecha registrada para este período.</p>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Proveedor</TableHead>
                          <TableHead>Pagado en el período</TableHead>
                          <TableHead>Saldo pendiente actual</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.suppliers.map((s) => (
                          <TableRow key={s.id}>
                            <TableCell>{s.name}</TableCell>
                            <TableCell>{currency(s.paid)}</TableCell>
                            <TableCell>{currency(s.pending)}</TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="font-semibold">
                          <TableCell>Total general</TableCell>
                          <TableCell>{currency(report.total)}</TableCell>
                          <TableCell>{currency(report.pendingTotal)}</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                  <h3 className="font-medium">Abonos del período</h3>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Fecha</TableHead>
                          <TableHead>Proveedor</TableHead>
                          <TableHead>Concepto / proyecto</TableHead>
                          <TableHead>Abono</TableHead>
                          <TableHead>Correcciones</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.rows.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell className="whitespace-nowrap">{longDate(r.date)}</TableCell>
                            <TableCell>{r.person}</TableCell>
                            <TableCell>
                              {r.concept}
                              <p className="text-xs text-muted-foreground">{r.project}</p>
                            </TableCell>
                            <TableCell>{currency(r.amount)}</TableCell>
                            <TableCell>
                              {data?.supplierPayments?.find((e) => e.id === r.id) && (
                                <SupplierCorrection
                                  entry={data.supplierPayments.find((e) => e.id === r.id)!}
                                  onDone={() => setRetry((r) => r + 1)}
                                />
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="font-semibold">
                          <TableCell colSpan={3}>Total general</TableCell>
                          <TableCell>{currency(report.total)}</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
              <details className="rounded-md border p-3">
                <summary className="cursor-pointer">
                  Históricos y ajustes sin fecha: {currency(report.historicalTotal)}
                </summary>
                <p className="my-2 text-sm">
                  Histórico original: {currency(report.historicalOriginalTotal)} · Ajustes sin
                  fecha: {currency(report.historicalAdjustmentTotal)} · Neto sin fecha:{" "}
                  {currency(report.historicalTotal)}
                </p>
                <p className="my-2 text-sm text-muted-foreground">
                  No se incluyen en ningún período. Ya están descontados de los saldos; no vuelvas a
                  registrarlos como nuevos abonos.
                </p>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Proveedor</TableHead>
                        <TableHead>Concepto</TableHead>
                        <TableHead>Importe sin fecha</TableHead>
                        <TableHead>Correcciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.historical.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>{r.name}</TableCell>
                          <TableCell>
                            {r.concept}
                            {r.kind === "adjustment" ? " · Ajuste" : ""}
                          </TableCell>
                          <TableCell>{currency(r.amount)}</TableCell>
                          <TableCell>
                            {data?.supplierPayments?.find((e) => e.id === r.id) && (
                              <SupplierCorrection
                                entry={data.supplierPayments.find((e) => e.id === r.id)!}
                                onDone={() => setRetry((r) => r + 1)}
                              />
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </details>
            </>
          )
        )}
      </CardContent>
    </Card>
  );
}

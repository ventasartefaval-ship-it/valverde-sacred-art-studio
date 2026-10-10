import { useState } from "react";
import { useStore } from "@/lib/store";
import { commissionToday } from "@/lib/commissions";
import { monthlyDeliveries, deliveryDate, monthLabel } from "@/lib/sales-planning";
import { longDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
export function ProjectDeliveries({ onOpen }: { onOpen: (id: string) => void }) {
  const { projects, clients, loading, loadError } = useStore();
  const today = commissionToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const report = monthlyDeliveries(projects, month, today);
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Entregas por mes</CardTitle>
        <label className="max-w-xs">
          Mes de entrega
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <p>Cargando entregas…</p>
        ) : loadError ? (
          <p role="alert">No se pudieron consultar las entregas: {loadError}</p>
        ) : (
          <>
            <p className="font-medium">
              Para {monthLabel(month)} hay {report.pending} entregas pendientes y {report.delivered}{" "}
              entregadas.{" "}
              {report.overdue > 0 ? `${report.overdue} tienen la fecha prometida vencida.` : ""}
            </p>
            <p className="text-sm text-muted-foreground">
              Se usa únicamente la fecha prometida de entrega. Plazo habitual: 50 días calendario
              desde la venta.
            </p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
                      "Fecha prometida de entrega",
                      "Proyecto / obra",
                      "Cliente",
                      "Estado de producción",
                      "Entrega",
                      "Acciones",
                    ].map((x) => (
                      <TableHead key={x}>{x}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.rows.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="whitespace-nowrap">
                        {longDate(deliveryDate(p))}
                      </TableCell>
                      <TableCell>
                        {p.name}
                        <p className="text-xs">{p.code}</p>
                      </TableCell>
                      <TableCell>
                        {clients.find((c) => c.id === p.clientId)?.name || "Sin cliente"}
                      </TableCell>
                      <TableCell>{p.status}</TableCell>
                      <TableCell>
                        {p.status === "Entregado"
                          ? "Entregado"
                          : deliveryDate(p) < today
                            ? "Vencida"
                            : "Pendiente"}
                      </TableCell>
                      <TableCell>
                        <Button variant="outline" size="sm" onClick={() => onOpen(p.id)}>
                          Ver proyecto
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!report.rows.length && (
                    <TableRow>
                      <TableCell colSpan={6}>No hay entregas registradas para este mes.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            {report.undated.length > 0 && (
              <details>
                <summary>{report.undated.length} proyectos sin fecha de entrega</summary>
                {report.undated.map((p) => (
                  <p key={p.id}>
                    <Button variant="link" onClick={() => onOpen(p.id)}>
                      {p.name}
                    </Button>
                  </p>
                ))}
              </details>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

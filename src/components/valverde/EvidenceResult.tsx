import type { Evidence } from "@/lib/valverde/assistant";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** Tablas estructuradas para finanzas; el resto conserva literalmente los datos de la fuente. */
export function EvidenceResult({ source }: { source: Evidence }) {
  if (source.module.startsWith("Cerebro Valverde"))
    return (
      <div className="rounded-md bg-muted/40 p-4 whitespace-pre-wrap break-words text-sm">
        {source.text}
      </div>
    );
  const tables = source.tables ?? [
    {
      columns: ["Concepto / registro", "Información"],
      rows: source.text
        .split("\n")
        .filter((line) => line.trim())
        .map((line) => {
          const at = line.indexOf(":");
          return at > 0 ? [line.slice(0, at), line.slice(at + 1).trim()] : ["Detalle", line];
        }),
    },
  ];
  return (
    <div className="min-w-0 space-y-4">
      {tables.map((table, i) => (
        <div key={i} className="min-w-0">
          {table.title && <h4 className="mb-2 font-semibold text-sm">{table.title}</h4>}
          <div
            className="overflow-x-auto rounded-md border"
            role="region"
            aria-label={table.title || source.title}
            tabIndex={0}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  {table.columns.map((column, j) => (
                    <TableHead key={j} className="whitespace-nowrap">
                      {column}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((row, j) => (
                  <TableRow key={j} className={row[0] === "TOTAL" ? "bg-muted font-semibold" : ""}>
                    {row.map((cell, k) => (
                      <TableCell
                        key={k}
                        className={
                          cell.includes("$")
                            ? "whitespace-nowrap text-right tabular-nums"
                            : "min-w-32 whitespace-pre-wrap break-words"
                        }
                      >
                        {cell}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                {!table.rows.length && (
                  <TableRow>
                    <TableCell colSpan={table.columns.length}>
                      Sin registros para esta consulta.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      ))}
      {source.notes?.map((note, i) => (
        <p key={i} className="text-sm text-muted-foreground">
          {note}
        </p>
      ))}
    </div>
  );
}

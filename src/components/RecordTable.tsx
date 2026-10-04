import { Fragment, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
export function RecordTable<T>({
  rows,
  rowKey,
  columns,
  renderDetails,
  label,
}: {
  rows: T[];
  rowKey: (row: T) => string;
  columns: { title: string; value: (row: T) => ReactNode; numeric?: boolean }[];
  renderDetails: (row: T) => ReactNode;
  label: string;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <section className="my-5 space-y-2" aria-label={label}>
      <p className="text-xs text-muted-foreground">
        {rows.length} registros · Abra «Ver detalle» para consultar toda la información y las
        acciones. En el celular puede deslizar la tabla horizontalmente.
      </p>
      <div className="overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{label}</caption>
          <thead className="bg-muted">
            <tr>
              {columns.map((c) => (
                <th
                  scope="col"
                  key={c.title}
                  className={`whitespace-nowrap p-3 ${c.numeric ? "text-right" : ""}`}
                >
                  {c.title}
                </th>
              ))}
              <th scope="col" className="p-3">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const id = rowKey(row);
              const open = expanded === id;
              return (
                <Fragment key={id}>
                  <tr className="border-t hover:bg-muted/40">
                    {columns.map((c) => (
                      <td
                        key={c.title}
                        className={`p-3 align-top ${c.numeric ? "text-right tabular-nums whitespace-nowrap" : "min-w-28"}`}
                      >
                        {c.value(row)}
                      </td>
                    ))}
                    <td className="p-3 align-top">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-expanded={open}
                        onClick={() => setExpanded(open ? null : id)}
                      >
                        {open ? "Cerrar detalle" : "Ver detalle"}
                      </Button>
                    </td>
                  </tr>
                  {open && (
                    <tr className="border-t bg-muted/20">
                      <td className="p-3" colSpan={columns.length + 1}>
                        {renderDetails(row)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={columns.length + 1} className="p-6 text-muted-foreground">
                  No hay registros para mostrar.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

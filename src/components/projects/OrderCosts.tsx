import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { orderCost } from "@/lib/projects/model";
import { linkOrderCost } from "@/lib/projects/repo";
import type { ProductionStep } from "@/lib/types";
import { currency } from "@/lib/format";
export function OrderCosts({ step }: { step: ProductionStep }) {
  const { expenses, laborEntries, purchases, refresh } = useStore();
  const [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(false);
  const costs = [
    ...expenses
      .filter((c) => c.projectId === step.projectId)
      .map((c) => ({ ...c, label: c.concept, kind: "expense" as const })),
    ...laborEntries
      .filter((c) => c.projectId === step.projectId)
      .map((c) => ({ ...c, label: c.person, kind: "labor" as const })),
  ];
  const linked = costs.filter((c) => c.productionStepId === step.id);
  const paid = purchases
    .filter((p) =>
      linked.some((c) =>
        c.kind === "expense" ? p.sourceCostId === c.id : p.sourceLaborId === c.id,
      ),
    )
    .reduce((s, p) => s + p.paid, 0);
  async function link() {
    setBusy(true);
    try {
      const [kind, id] = selected.split(":");
      await linkOrderCost(kind as "expense" | "labor", id!, step.id);
      await refresh();
      setSelected("");
      toast.success("Costo vinculado; no se creó otro pago");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="mt-2 text-sm">
      <summary>
        Costos: {currency(orderCost(step.id, expenses, laborEntries))} · presupuesto{" "}
        {currency(step.estimatedCost ?? 0)}
      </summary>
      <p className="my-2">
        Pagos de cuentas vinculadas: {currency(paid)}. Los costos y pagos históricos sin vínculo no
        se atribuyen automáticamente.
      </p>
      <ul>
        {linked.map((c) => (
          <li key={`${c.kind}:${c.id}`}>
            {c.label} · {currency(c.amount)}
          </li>
        ))}
      </ul>
      <label className="my-2 grid gap-1">
        Vincular un costo existente del proyecto
        <select
          className="max-w-full rounded border bg-background p-2"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Seleccione costo sin orden asignada</option>
          {costs
            .filter((c) => !c.productionStepId)
            .map((c) => (
              <option key={`${c.kind}:${c.id}`} value={`${c.kind}:${c.id}`}>
                {c.label} · {currency(c.amount)}
              </option>
            ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!selected || busy} onClick={() => void link()}>
          Vincular sin duplicar
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link to="/gastos" search={{ proyecto: step.projectId, orden: step.id }}>
            Registrar costo o mano de obra
          </Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link to="/proveedores">Registrar pago en cuenta existente</Link>
        </Button>
      </div>
    </details>
  );
}
